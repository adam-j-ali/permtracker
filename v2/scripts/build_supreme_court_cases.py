#!/usr/bin/env python3
"""The Supreme Court's immigration cases, from the Court's own lists: docket, question, days, result and opinion.

    python3 scripts/build_supreme_court_cases.py --dry-run          # read and print, write nothing
    python3 scripts/build_supreme_court_cases.py                    # read and write supreme_court_cases
    python3 scripts/build_supreme_court_cases.py --cache <folder>   # keep what's read, so a stopped run carries on
    python3 scripts/build_supreme_court_cases.py --terms 25,26      # only these terms
    python3 scripts/build_supreme_court_cases.py --recent 3         # the newest three lists (the server's weekly run)

It reads PDFs with pdftotext where it's installed and pdfplumber where it isn't (the server); both give the same rows,
compared on every saved file on Dec 24 2026. The weekly run is permtracker-uscis@supreme-court.timer. Three lists
hold the current term and the one before it even after the Court has opened the next term's.

THE SOURCES, all on supremecourt.gov, whose robots.txt asks crawlers to wait a second between pages:
- the granted and noted lists, one PDF a term from October 2007, each linked from the lists' own page: docket number,
  name, the day the Court took the case, the argument, the decision and its result;
- the question presented, one PDF a case. The newer lists link it, always as /qp/<term>-<five digits>qp.pdf, and the
  older lists carry no links, so theirs is asked for under the same form. A case with no such file is counted aloud;
- the slip opinion pages, which the Court keeps for the terms it hasn't bound yet: the opinion's own file and the
  Court's one-paragraph summary of what it decided. Rulings on emergency applications (26A308) are on these pages alone.

A binding term's page answers with the list of bound volumes, so an older opinion has no page of its own at the Court.
CourtListener's search has one, and it needs COURTLISTENER_TOKEN: with it set, up to --opinions of the missing links
are asked for in a run, at its five a minute. Without it the case links its docket at the Court.

WHICH CASES. A case is kept when the question the Court took, or its summary of the decision, is about immigration
(IMMIGRATION below). The parties' names don't decide it: an attorney general is a party to every kind of case.

NAMES. A person named in a case is shown by initials, as everywhere on the policy page (lib_case_captions.py). An
official sued in office, an agency, a company and a state are printed. A caption the rule can't settle is held out and
printed for a person to rule on in CAPTIONS. A question or summary that might still name someone is left out, and the
link to the Court's file stays.
"""
from __future__ import annotations

import argparse
import html
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_court_opinions as courts  # noqa: E402
import lib_case_captions as cc  # noqa: E402
import lib_gov_data as gov  # noqa: E402
from lib_days import today_et  # noqa: E402

COURT = "https://www.supremecourt.gov"
LISTS = f"{COURT}/orders/grantednotedlists.aspx"
SCRIPT = "build_supreme_court_cases.py"
TABLE = "supreme_court_cases"
FIRST_TERM = 7
GAP_S = 1.1
CL_GAP_S = 15

DDL = f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    docket TEXT PRIMARY KEY,
    term INTEGER NOT NULL,
    name TEXT NOT NULL,
    question TEXT,
    question_url TEXT,
    granted_on TEXT,
    argued_on TEXT,
    decided_on TEXT,
    result TEXT,
    outcome TEXT NOT NULL,
    summary TEXT,
    opinion_url TEXT,
    docket_url TEXT NOT NULL,
    read_on TEXT NOT NULL)"""
COLUMNS = ("docket", "term", "name", "question", "question_url", "granted_on", "argued_on", "decided_on", "result",
           "outcome", "summary", "opinion_url", "docket_url", "read_on")

IMMIGRATION = re.compile(
    r"\bimmigra|\bnon-?citizens?\b|\baliens?\b(?!\s+tort)|\basylum\b|\brefugees?\b|\bnaturaliz|\bdenaturaliz"
    r"|\bdeport(?:ed|able|ation)|\b(?:im)?migrant|\bnonimmigrant|\bvisas?\b|\bremoval (?:proceeding|order|of (?:an )?alien)"
    r"|\border of removal|\bwithholding of removal|\blawful permanent resident|\btemporary protected status"
    r"|\bbirthright citizenship|\b8 U\. ?S\. ?C\. ?(?:§+ ?)?1[1-6]\d\d", re.I)
# "Alien Tort Statute", "alien to our notions of justice" and a card company share the words.
NOT_IMMIGRATION = re.compile(r"\balien tort (?:statute|claims act)\b|\balien to\b|\bVisa (?:Inc|U\.S\.A)\.?", re.I)

STATES = frozenset("""alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho
illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri
montana nebraska nevada ohio oklahoma oregon pennsylvania tennessee texas utah vermont virginia washington wisconsin
wyoming""".split()) | {"new hampshire", "new jersey", "new mexico", "new york", "north carolina", "north dakota",
                       "rhode island", "south carolina", "south dakota", "west virginia"}
# Organizations whose name is one word, which the shared rule reads as a surname.
GROUPS = frozenset({"naacp"})
# Officials sued in office whom the shared list (2009 on) doesn't hold, with the years a caption could carry them.
OFFICIALS = {"gonzales": (2005, 2008), "keisler": (2007, 2008), "mukasey": (2007, 2010), "chertoff": (2005, 2010),
             "rice": (2005, 2010), "johnson": (2020, 2023), "bush": (2001, 2010), "albence": (2019, 2021),
             "scialabba": (2013, 2014), "jennings": (2014, 2018)}
# Surnames many people share, with the shared list's own. One is an official's only when the Court's list prints the
# office beside it, or in a case read by a person (REVIEWED); otherwise it's initials.
COMMON = cc.COMMON_OFFICIAL_SURNAMES | frozenset(
    "gonzales rice bush jennings nielsen garland mullin blanche kerry kelly duke wilkinson keisler rosen".split())
REVIEWED = {
    "15-1204": {"jennings"}, "16-1363": {"nielsen"}, "18-725": {"barr"}, "18-776": {"barr"}, "18-1015": {"barr"},
    "18-1432": {"barr"}, "19-896": {"johnson"}, "19-897": {"johnson"}, "20-322": {"garland"}, "20-979": {"garland"},
    "19-438": {"wilkinson"}, "19-863": {"garland"}, "19-1155": {"garland"}, "21-1436": {"garland"}, "22-23": {"garland"},
    "22-331": {"garland"},
    "22-666": {"garland"}, "22-674": {"garland"}, "22-884": {"garland"}, "25-5": {"mullin"}, "25-429": {"blanche"},
    "25-1083": {"mullin"}, "26A560": {"mullin"},
}
# About something else, though the question mentions someone's immigration status.
OTHER_SUBJECT = {"12-820", "18-1447"}  # a child taken abroad, under the Hague Convention; property lost in a war
# A person's ruling on a caption the rule can't settle: docket to the name as it's printed.
CAPTIONS: dict[str, str] = {
    "26A560": "Mullin v. Friends of the Ruidosa Church",
    "26-426": "Department of Homeland Security v. D.V.D.",
    "25-5": "Mullin v. Al Otro Lado",  # an organization
}
# Words these questions and summaries capitalise that are never a person here, past the shared list.
WORDS = frozenset("""first second third fourth fifth sixth seventh eighth ninth tenth eleventh circuits convention against
torture illegal reform responsibility control social temporary protected enemies suspension due process migrant protocols
memoranda systematic verification entitlements limited provision justice justices reopen reconsider alternatively assuming
appellate stat ij ij's administrative guarantee equal religion speech free establishment
question questions should did revocation guidance deferred childhood arrivals controlled substances
children protecting meaning value civil law guidelines certiorari u.s.-mexico fourteenth lpr's
""".split())
ACRONYMS = frozenset("IIRIRA IRCA AEDPA USCIS DAPA DACA SAVE SEVP HIAS NAACP EAJA FARRA".split())
# An office after a party's name ("Holder, Att'y Gen.").
_TITLE = re.compile(r",\s*(?:acting\s+)?(?:att[’']?y|attorney|sec(?:retary|[’']?y)?\b|supt|warden|dir(?:ector)?\b|comm[’']?r|president|"
                    r"commissioner|gov(?:ernor)?\b|field|interim|district|u\.? ?s\.?\s+att).*$", re.I)

LOWER = frozenset("of the and for in on to by et al".split())
_DATE = r"(\d{1,2})/(\d{1,2})/(\d{2})"
_DOCKET = re.compile(r"^\s{0,3}(\d{2}-\d{1,5}|\d{1,3}, Orig\.?|\d{2}A\d{1,4})[)(*#†\s]*(?:(?:\d\s+)?(C[A-Z]{2})\s+)?(\S.*)$")
_FIELD = re.compile(r"^\s*(?:Courts?|Argument Date|Reargument Date|Order|Author|Result|Granted?|Probable|Certified|Juris)\b.*", re.I)


def day(m: re.Match | None) -> str | None:
    return f"20{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}" if m else None


def tidy_result(text: str) -> str:
    """A result on one line, without the page number under it, and a footnote's figure set against its words."""
    line = re.sub(r"\s*-\s?\d+\s?-$", "", " ".join(text.split()))
    return re.sub(r"(?<=; )(\d) (?=[A-Z])", r"\1", line)


def parse_list(text: str, term: int) -> list[dict]:
    """Each case on a term's granted and noted list (pdftotext -layout), in its order."""
    blocks: list[tuple[re.Match, list[str]]] = []
    for line in text.splitlines():
        m = _DOCKET.match(line)
        if m and " V. " in f" {m[3].upper()} ":
            blocks.append((m, []))
        elif m and re.match(r"^\s{0,3}\d", line) and m[2]:
            blocks.append((m, []))
        elif blocks:
            blocks[-1][1].append(line)
    # Cases heard together are bracketed: the days stand once, under the last of them.
    for i in range(len(blocks) - 2, -1, -1):
        if ")" in blocks[i][0][0][:len(blocks[i][0][0]) - len(blocks[i][0][3])] and not any(_FIELD.match(x) for x in blocks[i][1]):
            blocks[i][1].extend(["", *[x for x in blocks[i + 1][1] if _FIELD.match(x)]])
    out = []
    group = 0
    for i, (m, lines) in enumerate(blocks):
        bracket = ")" in m[0][:len(m[0]) - len(m[3])]
        if not bracket or not i or ")" not in blocks[i - 1][0][0][:len(blocks[i - 1][0][0]) - len(blocks[i - 1][0][3])]:
            group += 1
        name = [m[3].strip()]
        for line in lines:
            if not line.strip():
                if len(name) and any(_FIELD.match(x) for x in lines):
                    continue
                break
            if _FIELD.match(line):
                break
            name.append(line.strip())
        body = "\n".join(lines)
        reargued = re.search(rf"Reargument Date:\s*{_DATE}", body)
        argued = reargued or re.search(rf"Argument Date:\s*{_DATE}", body)
        result = re.search(r"Result:\s*(.*?)(?:\n\s*\n|\Z)", body, re.S)
        # A case that ended without an opinion: its last day is an order's.
        order = re.search(rf"Order:\s*{_DATE}\s*[–-]\s*([^\n]*(?:VACATED|DISMISS|AFFIRMED|REVERSED|WITHDRAWN).*?)(?:\n\s*\n|\Z)", body, re.S)
        ended = order or (re.search(rf"Order Date:\s*{_DATE}", body) if result else None)
        out.append({
            "docket": m[1].rstrip("."), "term": 2000 + term, "group": group if bracket else None, "caption": " ".join(" ".join(name).split()),
            "granted_on": day(re.search(rf"\bGrant(?:ed)?:\s*{_DATE}", body)),
            "argued_on": day(argued),
            "decided_on": day(re.search(rf"\bDecided:\s*{_DATE}", body)) or day(ended),
            "result": tidy_result(result[1] if result else order[4]) if result or order else None,
        })
    return out


def parse_slips(page: str) -> dict[str, dict]:
    """{docket: the opinion's day, name, file and summary} from a term's slip opinion page; {} for a bound term."""
    out = {}
    for row in re.findall(r"<tr>(.*?)</tr>", page, re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        link = re.search(r"<a href='([^']+\.pdf[^']*)'[^>]*?title=\"([^\"]*)\"[^>]*>(.*?)</a>", row, re.S)
        if not link or len(cells) < 4:
            continue
        docket = re.sub(r"<[^>]+>|\s+", " ", cells[2]).strip()
        out[docket] = {
            "decided_on": day(re.search(_DATE, cells[1])),
            "opinion_url": urllib.parse.urljoin(COURT, html.unescape(link[1])),
            "summary": " ".join(html.unescape(link[2]).split()) or None,
            "caption": " ".join(html.unescape(re.sub(r"<[^>]+>", "", link[3])).split()),
        }
    return out


def parse_question(text: str) -> str | None:
    """The question itself: what follows "the questions presented are", or the first numbered or "whether" question,
    without the case's story before it or the grant notes after it."""
    m = re.search(r"QUESTIONS?\s+PRESENTED[^\n]*\n(.*)", text, re.S | re.I)
    if not m:
        return None
    body = re.split(r"\n\s*(?:CERT\.? GRANTED|ORDER OF|GRANTED LIMITED|CONSOLIDATED|EXPEDITED|LOWER COURT CASE|LIMITED TO|RESTORED TO|JUSTICE [A-Z]+ TOOK|"
                    r"PROBABLE JURISDICTION|THE (?:MOTION|PETITION|ORDER|APPLICATION)|JURISDICTION POSTPONED|"
                    r"IN ADDITION TO THE QUESTION)", m[1])[0]
    # The Court's own notes after a question are lines set whole in capitals, whatever they say.
    note = re.search(r"\n[^a-z\n]*[A-Z]{3,}[^a-z\n]*[A-Z]{3,}[^a-z\n]*[A-Z]{3,}[^a-z\n]*(?=\n|\Z)", body)
    if note and re.search(r"[a-z]{4}", body[:note.start()]):
        body = body[:note.start()]
    body = " ".join(body.replace("\f", " ").split())
    lead = list(re.finditer(r"(?:questions?(?: presented)?(?: for review)?(?: here)? (?:is|are|follows?)|following questions?"
                            r"|as follows)\b[^.:]{0,40}:\s*", body, re.I))
    if lead and len(body) - lead[0].end() > 40:
        body = body[lead[0].end():]
    elif not re.match(r"(?:(?:1\.|\(1\))\s*)?(?:whether|does|did|is|are|may|can|do)\b", body, re.I):
        # One sentence that says so beats a "1." that opens the story.
        ask = re.search(r"\bThe questions? presented (?:is|are) ", body) or re.search(r"(?:\b1\. |The questions? presented (?:is|are) |\bWhether )", body)
        if ask and len(body) - ask.start() > 40:
            body = body[ask.start():]
    return body or None


def title_name(caption: str) -> str:
    """A list's capitals as a name: "NIELSEN V. PREAP" is "Nielsen v. Preap". A mixed-case name is kept."""
    text = re.sub(r"\s+V\.?\s+", " v. ", caption)
    if any(w.islower() and len(w) > 2 for w in re.findall(r"[A-Za-z]+", text)):
        return text
    words = []
    for i, w in enumerate(text.split()):
        low = w.lower()
        if low == "v." or (i and low.strip(".,") in LOWER):
            words.append(low)
        elif re.fullmatch(r"(?:[A-Z]\.){2,}|DHS|USCIS|ICE|INS|LLC|USA|NAACP|AFL-CIO", w.strip(",")):
            words.append(w)
        else:
            words.append("-".join(re.sub(r"[A-Za-z]", lambda m: m[0].upper(), p.lower(), count=1) for p in w.split("-")))
    return " ".join(words)


def heard_together(cases: list[dict], texts: dict[str, str] | None = None) -> dict[str, set[str]]:
    """{docket: every docket the Court heard with it}: bracketed on its list, or named as consolidated in either's
    question file."""
    together: dict[str, set[str]] = {}

    def join(a: str, z: str) -> None:
        both = together.get(a, {a}) | together.get(z, {z})
        for d in both:
            together[d] = both

    lead: dict[tuple, str] = {}
    for c in cases:
        if c.get("group") is not None:
            join(lead.setdefault((c["term"], c["group"]), c["docket"]), c["docket"])
    for docket, text in (texts or {}).items():
        for said in re.findall(r"CONSOLIDATED WITH([^A-Za-z]{0,80}(?:AND[^A-Za-z]{0,40})?)", text or "", re.I):
            for other in re.findall(r"\d{2}-\d{1,5}", said):
                join(docket, other)
    return together


def _public_side(side: str, year: int, *, sure: bool) -> str | None:
    """"state" or "official" for a side this file knows and the shared rule doesn't; None otherwise. `sure`: the list
    prints the office beside the name, or a person has read the case."""
    key = side.strip(" ,.").lower()
    if key in STATES or key in GROUPS:
        return "state"
    if key in COMMON and not sure:
        return None
    lo, hi = OFFICIALS.get(key, (0, -1))
    # At the Court an official is as often the petitioner, so the shared list's caution about the first side is lifted.
    if lo <= year <= hi or cc.is_official(side.strip(" ,."), year, 1):
        return "official"
    return None


def _sides(caption: str) -> list[tuple[str, bool]]:
    """Each side of a caption without its office, and whether an office was printed beside it."""
    return [(_TITLE.sub("", s), bool(_TITLE.search(s))) for s in re.split(r"\s+v\.\s+", title_name(caption))]


def name_case(docket: str, caption: str, year: int, *, listed: str | None = None) -> tuple[str | None, cc.Caption, str | None]:
    """(the name to print, the caption's people for redacting, why it's held). `listed` is the granted list's own
    caption, which prints an official's office where the opinion's leaves it out."""
    read = _sides(caption)
    sides = [s for s, _ in read]
    key = lambda s: s.strip(" ,.").lower()  # noqa: E731
    also = _sides(listed) if listed else []
    kinds = []
    for pos, (side, office) in enumerate(read):
        office = office or (pos < len(also) and also[pos][1] and key(also[pos][0]) == key(side))
        kinds.append(_public_side(side, year, sure=office or key(side) in REVIEWED.get(docket, set())))
    # Both sides an official's surname: one of them is a private person, so the shared rule decides each.
    if kinds.count("official") > 1:
        kinds = [None if k == "official" else k for k in kinds]
    shown, whole = [], cc.Caption(text="", held=None)
    for pos, (side, kind) in enumerate(zip(sides, kinds)):
        if kind:
            shown.append(side.strip(" ,"))
            whole.orgs.update(w.lower().strip(".,") for w in side.split())
            continue
        one = cc.caption_rule(side, context="court", year=None, ruling=None)
        whole.people += one.people
        whole.orgs |= one.orgs
        whole.held = whole.held or one.held
        # A side nobody has ruled on may be a person's name: its words stay out of the case's texts.
        if one.held and docket not in CAPTIONS:
            whole.people += [w for w in re.findall(r"[^\W\d_][\w’'-]{2,}", side) if w.lower() not in LOWER | cc.VOCAB | WORDS]
        shown.append(one.text)
    if docket in CAPTIONS:
        return CAPTIONS[docket], whole, None
    return (None if whole.held else " v. ".join(shown)), whole, whole.held


def people_of(cases: list[dict], year: int) -> list[str]:
    """The people in the other cases heard with one, so its text can't name them either."""
    return [p for c in cases for p in name_case(c["docket"], c["caption"], year)[1].people]


def check_text(text: str | None, cap: cc.Caption, limit: int = 900) -> tuple[str | None, list[str]]:
    """The text with the case's people as initials, or None and the words that may be someone's name."""
    allowed = cc.Caption(text="", held=None)
    allowed.people, allowed.orgs = cap.people, {*cap.orgs, *WORDS}
    safe, left = cc.safe_abstract(text, allowed, limit=limit, exempt_first=False)
    # The shared rule reads any short word in capitals as an acronym; in a text set in capitals it can be a surname.
    left += [w for w in re.findall(r"\b[A-Z]{4,6}\b", safe or "")
             if w not in ACRONYMS and w.lower() not in cc.VOCAB | WORDS | allowed.orgs]
    return (None, left) if left else (safe, [])


def safe_text(text: str | None, cap: cc.Caption, limit: int) -> str | None:
    """A question or summary with the case's people as initials; None when a word that may be a name is left."""
    return check_text(text, cap, limit)[0]


def outcome_of(result: str | None, decided: str | None, *, application: bool, past: bool = False) -> str:
    """One plain outcome from the list's result line."""
    if application:
        return "Emergency application ruled on"
    r = (result or "").upper()
    if not r and not decided:
        return "No ruling listed" if past else "Not decided yet"  # an old term's case isn't still waiting
    if "DISMISSED" in r or "REMOVED FROM" in r or "WITHDRAWN" in r:
        return "Dismissed"
    affirmed, reversed_, vacated = "AFFIRMED" in r, "REVERSED" in r, "VACATED" in r
    if affirmed and (reversed_ or vacated):
        return "Affirmed in part"
    if reversed_:
        return "Reversed"
    if vacated:
        return "Vacated"
    if affirmed:
        return "Affirmed"
    return "Decided"


def docket_url(docket: str) -> str:
    """The Court's docket page. It moved to a new system with the cases docketed from its October 2016 term on."""
    if re.match(r"(?:1[7-9]|[2-9]\d)(?:-|A)", docket):
        return f"{COURT}/docket/docketfiles/html/public/{docket}.html"
    return f"{COURT}/search.aspx?filename=/docketfiles/{docket}.htm"


def question_url(docket: str) -> str | None:
    m = re.fullmatch(r"(\d{2})-(\d{1,5})", docket)
    return f"{COURT}/qp/{m[1]}-{int(m[2]):05d}qp.pdf" if m else None


def is_immigration(*texts: str | None) -> bool:
    return any(t and IMMIGRATION.search(NOT_IMMIGRATION.sub(" ", t)) for t in texts)


class Reader:
    """Fetches at the pace the Court asks for, from the cache folder when it's there."""

    def __init__(self, cache: pathlib.Path | None):
        self.cache = cache
        self.last = 0.0
        if cache:
            cache.mkdir(parents=True, exist_ok=True)

    def get(self, url: str, *, fresh: bool = False) -> bytes | None:
        """The file, or None for a 404. Any other trouble raises: a failed read is never "no file"."""
        kept = self.cache / re.sub(r"[^A-Za-z0-9.]+", "_", url.removeprefix(COURT)) if self.cache else None
        if kept and kept.exists() and not fresh:
            data = kept.read_bytes()
            return data or None
        time.sleep(max(0.0, self.last + GAP_S - time.monotonic()))
        try:
            data = gov.fetch(url)
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            data = b""
        finally:
            self.last = time.monotonic()
        if kept:
            kept.write_bytes(data)
        return data or None


# What pdfplumber prints for a character the file's font doesn't name: 173 is a hyphen at a line's end, the rest are blanks.
_CID = re.compile(r"\(cid:(\d+)\)")


def page_lines(words: list[dict]) -> str:
    """A page's words set out as `pdftotext -layout` does: each on its line, at its place across the page counted from
    the page's left edge of text, a blank line where the page leaves one. The parsers read both."""
    said = []
    for w in words:
        text = _CID.sub(lambda m: "-" if m[1] == "173" else " ", w["text"]).strip()
        if text:
            said.append({**w, "text": text})
    if not said:
        return ""
    left = min(w["x0"] for w in said)
    lines: list[list[dict]] = []
    for w in sorted(said, key=lambda w: (w["bottom"], w["x0"])):
        # A raised footnote mark sits off its line's foot but mostly beside its words, so the overlap decides.
        tall = max(lines[-1], key=lambda x: x["bottom"] - x["top"]) if lines else w
        shared = min(w["bottom"], tall["bottom"]) - max(w["top"], tall["top"])
        if lines and shared >= 0.6 * min(w["bottom"] - w["top"], tall["bottom"] - tall["top"]):
            lines[-1].append(w)
        else:
            lines.append([w])
    out: list[str] = []
    last = None
    for line in lines:
        height = max(w["bottom"] - w["top"] for w in line)
        if last is not None and min(w["top"] for w in line) - last > height * 0.75:
            out.append("")
        last = max(w["bottom"] for w in line)
        text, end = "", None
        for w in sorted(line, key=lambda w: w["x0"]):
            column = round((w["x0"] - left) / CHAR_PT)
            # Words of one sentence sit a blank apart; only a wide gap is a column.
            text = text + " " if end is not None and w["x0"] - end < 2.5 * CHAR_PT else (f"{text} " if text else "").ljust(column)
            text, end = text + w["text"], w["x1"]
        out.append(text)
    return "\n".join(out)


CHAR_PT = 6  # a character's width in points, near enough for these pages


def hyphens_back(chars: list[dict]) -> None:
    """Some of these files call their line-end hyphen a blank. It's drawn a quarter to a third wider than the font's own
    blank, which tells them apart; a blank twice as wide is a real gap."""
    narrow: dict[tuple, float] = {}
    font = lambda c: (c["fontname"], round(c["size"], 1))  # noqa: E731
    blanks = [c for c in chars if c["text"] == " "]
    for c in blanks:
        narrow[font(c)] = min(narrow.get(font(c), 1e9), c["x1"] - c["x0"])
    for c in blanks:
        if 1.2 < (c["x1"] - c["x0"]) / max(narrow[font(c)], 0.01) < 1.5:
            c["text"] = "-"


def page_text(page) -> str:
    hyphens_back(page.chars)
    # In the file's own order: some lists draw a blank on top of a word, which sorting by place would split it at.
    return page_lines(page.extract_words(use_text_flow=True))


def plumber_text(data: bytes) -> str:
    import pdfplumber  # the server has it, and no pdftotext

    with pdfplumber.open(io.BytesIO(data)) as doc:
        return "\n\f".join(page_text(page) for page in doc.pages)


def pdf_text(data: bytes) -> str:
    if not shutil.which("pdftotext"):
        return plumber_text(data)
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data)
        f.flush()
        return subprocess.run(["pdftotext", "-layout", f.name, "-"], check=True, capture_output=True,
                              timeout=60).stdout.decode("utf-8", "replace")


def list_urls(page: str) -> dict[int, str]:
    """{term: the granted and noted list's PDF} as the Court's page links them."""
    return {int(m[2]): urllib.parse.urljoin(LISTS, m[1])
            for m in re.finditer(r'href="((\d{2})grantednotedlist\.pdf)"', page)}


def newest_terms(urls: dict[int, str], n: int) -> list[int]:
    return sorted(urls)[-n:]


def build(reader: Reader, terms: list[int] | None = None, say=print, recent: int | None = None) -> tuple[list[dict], list[str], dict[str, str | None]]:
    """(the rows to write, what a person should look at, {each docket read: its name, None when it's held})."""
    urls = list_urls((reader.get(LISTS, fresh=True) or b"").decode("utf-8", "replace"))
    if not urls:
        raise RuntimeError("the Court's page of granted and noted lists has no lists on it")
    if recent:
        terms = newest_terms(urls, recent)
    wanted = sorted(t for t in urls if t >= FIRST_TERM and (not terms or t in terms))
    if not wanted:
        raise RuntimeError(f"none of the terms asked for is on the Court's page: {terms}")
    newest = max(urls)
    slips: dict[str, dict] = {}
    for t in sorted({*wanted, *(x + 1 for x in wanted if x < newest)}):
        found = parse_slips((reader.get(f"{COURT}/opinions/slipopinion/{t}", fresh=t >= newest - 1) or b"").decode("utf-8", "replace"))
        for v in found.values():
            v["term"] = 2000 + t
        slips |= found
    cases: dict[str, dict] = {}
    for t in wanted:
        read = parse_list(pdf_text(reader.get(urls[t], fresh=t >= newest - 1) or b""), t)
        if len(read) < 5 and t < newest:
            raise RuntimeError(f"October Term 20{t:02d}'s list gave only {len(read)} cases")
        for c in read:  # a case carried to the next term is on both lists: the later one has the outcome
            cases[c["docket"]] = c
        say(f"October Term 20{t:02d}: {len(read)} cases on the list")
    notes, rows, unread = [], [], 0
    texts: dict[str, str] = {}
    for docket, c in cases.items():
        q_url = question_url(docket)
        data = reader.get(q_url) if q_url else None
        text = pdf_text(data) if data else None
        texts[docket] = text or ""
        unread += bool(q_url and not data)
        slip = slips.get(docket, {})
        if docket not in OTHER_SUBJECT and is_immigration(text, slip.get("summary")):
            rows.append({**c, "question_raw": parse_question(text) if text else None,
                         "question_url": q_url if data else None, "slip": slip})
    in_terms = {2000 + t for t in wanted}
    for docket, slip in slips.items():
        if docket not in cases and slip["term"] in in_terms and is_immigration(slip["summary"]):
            rows.append({"docket": docket, "term": slip["term"], "caption": slip["caption"], "granted_on": None,
                         "argued_on": None, "decided_on": slip["decided_on"], "result": None, "question_raw": None,
                         "question_url": None, "slip": slip})
    if unread:
        notes.append(f"{unread} listed cases have no question file at the Court; they were judged on its summary alone")
    def named(r: dict) -> tuple[str | None, cc.Caption, str | None, int]:
        slip = slips.get(r["docket"], {})
        when = r["decided_on"] or slip.get("decided_on") or r["argued_on"] or r["granted_on"] or f"{r['term']}-10-01"
        return *name_case(r["docket"], slip.get("caption") or r["caption"], int(when[:4]), listed=r["caption"]), int(when[:4])

    together = heard_together(list(cases.values()), texts)
    names = {d: named(c)[0] for d, c in cases.items()}
    out = []
    today = today_et().isoformat()
    for r in rows:
        docket, slip = r["docket"], r["slip"]
        name, cap, held, year = named(r)
        names[docket] = name
        cap.people += people_of([cases[d] for d in sorted(together.get(docket, set()) - {docket}) if d in cases], year)
        if held:
            notes.append(f"HELD {docket} {r['caption']!r}: {held}")
            continue
        decided = r["decided_on"] or slip.get("decided_on")
        question, summary = safe_text(r["question_raw"], cap, 900), safe_text(slip.get("summary"), cap, 900)
        withheld = set()
        for kind, raw, kept in (("question", r["question_raw"], question), ("summary", slip.get("summary"), summary)):
            if raw and not kept:
                withheld.add(kind)
                notes.append(f"{docket}: the {kind} is left out, it may name someone: {check_text(raw, cap)[1][:6]}")
        result = safe_text(r["result"], cap, 300)
        out.append({
            "docket": docket, "term": r["term"], "name": name, "question": question, "question_url": r["question_url"],
            "granted_on": r["granted_on"], "argued_on": r["argued_on"], "decided_on": decided, "result": result,
            "outcome": outcome_of(r["result"], decided, application="A" in docket, past=r["term"] < 2000 + newest - 1),
            "summary": summary, "opinion_url": slip.get("opinion_url"), "docket_url": docket_url(docket), "read_on": today,
            "withheld": withheld, "cap": cap,
        })
    out.sort(key=lambda r: (r["decided_on"] or "9999", r["docket"]), reverse=True)
    return out, notes, names


def find_opinions(rows: list[dict], token: str, limit: int, say=print) -> int:
    """Fill the missing opinion links from CourtListener's search by docket number. Stops at its first refusal."""
    found = 0
    for r in [r for r in rows if r["decided_on"] and not r["opinion_url"]][:limit]:
        q = urllib.parse.urlencode({"type": "o", "court": "scotus", "q": f'docketNumber:"{r["docket"]}"'})
        try:
            answer = json.loads(courts.fetch_url(f"{courts.API}?{q}", time.sleep, token))
        except Exception as e:  # noqa: BLE001 - the links are extra: the archive stands without them
            say(f"CourtListener stopped answering after {found} links: {type(e).__name__}")
            break
        url = opinion_link(answer, r)
        if url:
            r["opinion_url"] = url
            found += 1
        time.sleep(CL_GAP_S)
    return found


def opinion_link(answer, row: dict) -> str | None:
    """The one opinion in the answer with this docket number, filed on the day the Court decided it."""
    hits = [h for h in (answer or {}).get("results", [])
            if row["docket"] in re.findall(r"\d{2}-\d{1,5}", str(h.get("docketNumber") or ""))
            and str(h.get("dateFiled") or "")[:10] == row["decided_on"]
            and re.match(r"/opinion/\d+/", str(h.get("absolute_url") or ""))]
    # Its address spells the case's name, so ours is written with the name as it's printed here.
    ids = {re.match(r"/opinion/(\d+)/", h["absolute_url"])[1] for h in hits}
    return courts.page_url(f"cl-{ids.pop()}", row["name"]) if len(ids) == 1 else None


def merge(row: dict, old: dict | None) -> dict:
    """The row to store. Something the Court's site no longer serves is kept from before, unless this run held it back,
    the case is printed under another name now, or it fails today's name rule."""
    new = {c: row.get(c) for c in COLUMNS}
    if not old or old["name"] != new["name"]:
        return new
    for kind in ("question", "summary"):
        if new[kind] is None and old.get(kind) and kind not in row.get("withheld", set()):
            new[kind] = check_text(old[kind], row.get("cap") or cc.Caption(text="", held=None))[0]
    new["opinion_url"] = new["opinion_url"] or old.get("opinion_url")
    return new


def statements(rows: list[dict], stored: list[dict], names: dict[str, str | None]) -> list[tuple[str, list]]:
    """What a run writes: held cases out, renamed ones without their old texts, then every row."""
    old = {r["docket"]: r for r in stored}
    writing = {r["docket"] for r in rows}
    out: list[tuple[str, list]] = []
    for docket, r in old.items():
        if docket in writing or docket not in names:
            continue
        if names[docket] is None:
            out.append((f"DELETE FROM {TABLE} WHERE docket = ?", [docket]))
        elif names[docket] != r["name"]:
            out.append((f"UPDATE {TABLE} SET name = ?, question = NULL, summary = NULL, result = NULL, opinion_url = NULL "
                        "WHERE docket = ?", [names[docket], docket]))
    sql = (f"INSERT INTO {TABLE} ({', '.join(COLUMNS)}) VALUES ({', '.join('?' * len(COLUMNS))}) ON CONFLICT(docket) DO UPDATE "
           f"SET {', '.join(f'{c} = excluded.{c}' for c in COLUMNS if c != 'docket')}")
    for r in rows:
        merged = merge(r, old.get(r["docket"]))
        out.append((sql, [merged[c] for c in COLUMNS]))
    return out


def write(db, rows: list[dict], names: dict[str, str | None]) -> int:
    from lib_db import query_dicts, run_stmts, stmt
    db.execute(DDL)
    stored = query_dicts(db, f"SELECT docket, name, question, summary, opinion_url FROM {TABLE}")
    return sum(run_stmts(db, [stmt(sql, args) for sql, args in statements(rows, stored, names)]))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--cache", type=pathlib.Path)
    only = ap.add_mutually_exclusive_group()
    only.add_argument("--terms", help="two-digit terms, comma-joined")
    only.add_argument("--recent", type=int, choices=range(1, 10), help="only the newest N terms on the Court's page")
    ap.add_argument("--opinions", type=int, default=100, help="how many missing opinion links to ask CourtListener for")
    args = ap.parse_args()
    started = time.time()
    rows, notes, names = build(Reader(args.cache), [int(t) for t in args.terms.split(",")] if args.terms else None,
                              recent=args.recent)
    token = (os.environ.get("COURTLISTENER_TOKEN") or "").strip()
    if token and args.opinions > 0:
        print(f"{find_opinions(rows, token, args.opinions)} opinion links from CourtListener")
    for n in notes:
        print(n)
    if args.dry_run:
        for r in rows:
            print(f"{r['docket']:>9} {r['name'][:48]:<48} G {r['granted_on']} A {r['argued_on']} D {r['decided_on']} "
                  f"{r['outcome']}{' +opinion' if r['opinion_url'] else ''}\n          {(r['question'] or '-')[:220]}")
        print(f"{len(rows)} cases; dry run, nothing written")
        return 0
    from lib_db import Database, note_pages_changed, record_run
    db = Database()
    try:
        written = write(db, rows, names)
    except BaseException as e:  # noqa: BLE001 - the run row must name the failure
        record_run(db, SCRIPT, status="failed", rows_written=0, note=str(e)[:200], started_at=started)
        raise
    record_run(db, SCRIPT, status="ok", rows_written=written, note=f"{len(rows)} cases", started_at=started)
    if written:
        note_pages_changed(f"{written} Supreme Court cases")
    print(f"{written} rows written of {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

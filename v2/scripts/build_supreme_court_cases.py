#!/usr/bin/env python3
"""The Supreme Court's immigration cases, from the Court's own lists: docket, question, days, result and opinion.

    python3 scripts/build_supreme_court_cases.py --dry-run          # read and print, write nothing
    python3 scripts/build_supreme_court_cases.py                    # read and write supreme_court_cases
    python3 scripts/build_supreme_court_cases.py --cache <folder>   # keep what's read, so a stopped run carries on
    python3 scripts/build_supreme_court_cases.py --terms 25,26      # only these terms (a yearly refresh)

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
import json
import os
import pathlib
import re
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
# Officials sued in office whom the shared list (2009 on) doesn't hold, with the years a caption could carry them.
OFFICIALS = {"gonzales": (2005, 2008), "keisler": (2007, 2008), "mukasey": (2007, 2010), "chertoff": (2005, 2010),
             "rice": (2005, 2010), "johnson": (2020, 2023), "bush": (2001, 2010), "albence": (2019, 2021),
             "scialabba": (2013, 2014), "jennings": (2014, 2018)}
# A private person who shares an official's surname in the years it would read as the official's, by docket.
PRIVATE = {"22-666": {"wilkinson"}, "15-1204": {"rodriguez"}}
# About something else, though the question mentions someone's immigration status.
OTHER_SUBJECT = {"12-820"}  # a child taken abroad, under the Hague Convention
# A person's ruling on a caption the rule can't settle: docket to the name as it's printed.
CAPTIONS: dict[str, str] = {
    "26A560": "Mullin v. Friends of the Ruidosa Church",
}
# Words these questions and summaries capitalise that are never a person here, past the shared list.
WORDS = frozenset("""first second third fourth fifth sixth seventh eighth ninth tenth eleventh circuits convention against
torture illegal reform responsibility control social temporary protected enemies suspension due process migrant protocols
memoranda systematic verification entitlements limited provision justice justices reopen reconsider alternatively assuming
appellate stat ij ij's administrative guarantee equal religion speech free establishment
""".split())
# An office after a party's name ("Holder, Att'y Gen.").
_TITLE = re.compile(r",\s*(?:acting\s+)?(?:att[’']?y|attorney|sec(?:retary|[’']?y)?\b|supt|warden|dir(?:ector)?\b|comm[’']?r|"
                    r"commissioner|gov(?:ernor)?\b|field|interim|district|u\.? ?s\.?\s+att).*$", re.I)

LOWER = frozenset("of the and for in on to by et al".split())
_DATE = r"(\d{1,2})/(\d{1,2})/(\d{2})"
_DOCKET = re.compile(r"^\s{0,3}(\d{2}-\d{1,5}|\d{1,3}, Orig\.?|\d{2}A\d{1,4})[)(*#†\s]*(?:(C[A-Z]{2})\s+)?(\S.*)$")
_FIELD = re.compile(r"^\s*(?:Court|Argument Date|Reargument Date|Order|Author|Result|Granted?|Probable|Certified|Juris)\b.*", re.I)


def day(m: re.Match | None) -> str | None:
    return f"20{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}" if m else None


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
        if ")" in blocks[i][0][0] and not any(_FIELD.match(x) for x in blocks[i][1]):
            blocks[i][1].extend(["", *[x for x in blocks[i + 1][1] if _FIELD.match(x)]])
    out = []
    for m, lines in blocks:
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
        out.append({
            "docket": m[1].rstrip("."), "term": 2000 + term, "caption": " ".join(" ".join(name).split()),
            "granted_on": day(re.search(rf"\bGrant(?:ed)?:\s*{_DATE}", body)),
            "argued_on": day(argued),
            "decided_on": day(re.search(rf"\bDecided:\s*{_DATE}", body)),
            "result": " ".join(result[1].split()) if result else None,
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
    body = re.split(r"\n\s*(?:CERT\.? GRANTED|ORDER OF|GRANTED LIMITED|CONSOLIDATED|EXPEDITED|LOWER COURT CASE|LIMITED TO|JUSTICE [A-Z]+ TOOK|"
                    r"PROBABLE JURISDICTION|THE (?:MOTION|PETITION|ORDER|APPLICATION)|JURISDICTION POSTPONED|"
                    r"IN ADDITION TO THE QUESTION)", m[1])[0]
    body = " ".join(body.replace("\f", " ").split())
    lead = list(re.finditer(r"(?:questions?(?: presented)?(?: for review)?(?: here)? (?:is|are|follows?)|following questions?"
                            r"|as follows)\b[^.:]{0,40}:\s*", body, re.I))
    if lead and len(body) - lead[0].end() > 40:
        body = body[lead[0].end():]
    elif not re.match(r"(?:1\.|\(1\)|whether|does|did|is|are|may|can|do)\b", body, re.I):
        ask = re.search(r"(?:\b1\. |The questions? presented (?:is|are) |\bWhether )", body)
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
        elif re.fullmatch(r"(?:[A-Z]\.){2,}|DHS|USCIS|ICE|INS|LLC|USA|AFL-CIO", w.strip(",")):
            words.append(w)
        else:
            words.append("-".join(re.sub(r"[A-Za-z]", lambda m: m[0].upper(), p.lower(), count=1) for p in w.split("-")))
    return " ".join(words)


def _public_side(side: str, year: int) -> str | None:
    """"state" or "official" for a side this file knows and the shared rule doesn't; None otherwise."""
    key = side.strip(" ,.").lower()
    if key in STATES:
        return "state"
    lo, hi = OFFICIALS.get(key, (0, -1))
    # At the Court an official is as often the petitioner, so the shared list's caution about the first side is lifted.
    if lo <= year <= hi or cc.is_official(side.strip(" ,."), year, 1):
        return "official"
    return None


def name_case(docket: str, caption: str, year: int) -> tuple[str | None, cc.Caption, str | None]:
    """(the name to print, the caption's people for redacting, why it's held)."""
    printed = title_name(caption)
    sides = [_TITLE.sub("", s) for s in re.split(r"\s+v\.\s+", printed)]
    private = PRIVATE.get(docket, set())
    kinds = [None if s.strip(" ,.").lower() in private else _public_side(s, year) for s in sides]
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
        shown.append(one.text)
    if docket in CAPTIONS:
        return CAPTIONS[docket], whole, None
    return (None if whole.held else " v. ".join(shown)), whole, whole.held


def check_text(text: str | None, cap: cc.Caption, limit: int = 900) -> tuple[str | None, list[str]]:
    """The text with the case's people as initials, or None and the words that may be someone's name."""
    allowed = cc.Caption(text="", held=None)
    allowed.people, allowed.orgs = cap.people, {*cap.orgs, *WORDS}
    return cc.safe_abstract(text, allowed, limit=limit, exempt_first=True)


def safe_text(text: str | None, cap: cc.Caption, limit: int) -> str | None:
    """A question or summary with the case's people as initials; None when a word that may be a name is left."""
    return check_text(text, cap, limit)[0]


def outcome_of(result: str | None, decided: str | None, *, application: bool) -> str:
    """One plain outcome from the list's result line."""
    if application:
        return "Emergency application ruled on"
    r = (result or "").upper()
    if not r and not decided:
        return "Not decided yet"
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


def pdf_text(data: bytes) -> str:
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data)
        f.flush()
        return subprocess.run(["pdftotext", "-layout", f.name, "-"], check=True, capture_output=True,
                              timeout=60).stdout.decode("utf-8", "replace")


def list_urls(page: str) -> dict[int, str]:
    """{term: the granted and noted list's PDF} as the Court's page links them."""
    return {int(m[2]): urllib.parse.urljoin(LISTS, m[1])
            for m in re.finditer(r'href="((\d{2})grantednotedlist\.pdf)"', page)}


def build(reader: Reader, terms: list[int] | None = None, say=print) -> tuple[list[dict], list[str]]:
    """(the rows to write, what a person should look at)."""
    urls = list_urls((reader.get(LISTS, fresh=True) or b"").decode("utf-8", "replace"))
    if not urls:
        raise RuntimeError("the Court's page of granted and noted lists has no lists on it")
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
    for docket, c in cases.items():
        q_url = question_url(docket)
        data = reader.get(q_url) if q_url else None
        text = pdf_text(data) if data else None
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
    out = []
    today = today_et().isoformat()
    for r in rows:
        docket, slip = r["docket"], r["slip"]
        when = r["decided_on"] or slip.get("decided_on") or r["argued_on"] or r["granted_on"] or f"{r['term']}-10-01"
        name, cap, held = name_case(docket, slip.get("caption") or r["caption"], int(when[:4]))
        if held:
            notes.append(f"HELD {docket} {r['caption']!r}: {held}")
            continue
        decided = r["decided_on"] or slip.get("decided_on")
        question, summary = safe_text(r["question_raw"], cap, 900), safe_text(slip.get("summary"), cap, 900)
        for kind, raw, kept in (("question", r["question_raw"], question), ("summary", slip.get("summary"), summary)):
            if raw and not kept:
                notes.append(f"{docket}: the {kind} is left out, it may name someone: {check_text(raw, cap)[1][:6]}")
        result = safe_text(r["result"], cap, 300)
        out.append({
            "docket": docket, "term": r["term"], "name": name, "question": question, "question_url": r["question_url"],
            "granted_on": r["granted_on"], "argued_on": r["argued_on"], "decided_on": decided, "result": result,
            "outcome": outcome_of(r["result"], decided, application="A" in docket),
            "summary": summary, "opinion_url": slip.get("opinion_url"), "docket_url": docket_url(docket), "read_on": today,
        })
    out.sort(key=lambda r: (r["decided_on"] or "9999", r["docket"]), reverse=True)
    return out, notes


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


def write(db, rows: list[dict]) -> int:
    """Insert or update each case; a link or text found before is kept when this run has none."""
    from lib_db import run_stmts, stmt
    db.execute(DDL)
    keep = {"question", "summary", "opinion_url"}
    sets = ", ".join(f"{c} = COALESCE(excluded.{c}, {TABLE}.{c})" if c in keep else f"{c} = excluded.{c}"
                     for c in COLUMNS if c != "docket")
    sql = (f"INSERT INTO {TABLE} ({', '.join(COLUMNS)}) VALUES ({', '.join('?' * len(COLUMNS))}) "
           f"ON CONFLICT(docket) DO UPDATE SET {sets}")
    return sum(run_stmts(db, [stmt(sql, [r[c] for c in COLUMNS]) for r in rows]))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--cache", type=pathlib.Path)
    ap.add_argument("--terms", help="two-digit terms, comma-joined")
    ap.add_argument("--opinions", type=int, default=100, help="how many missing opinion links to ask CourtListener for")
    args = ap.parse_args()
    started = time.time()
    rows, notes = build(Reader(args.cache), [int(t) for t in args.terms.split(",")] if args.terms else None)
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
    from lib_db import Database, record_run
    db = Database()
    try:
        written = write(db, rows)
    except BaseException as e:  # noqa: BLE001 - the run row must name the failure
        record_run(db, SCRIPT, status="failed", rows_written=0, note=str(e)[:200], started_at=started)
        raise
    record_run(db, SCRIPT, status="ok", rows_written=written, note=f"{len(rows)} cases", started_at=started)
    print(f"{written} rows written of {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

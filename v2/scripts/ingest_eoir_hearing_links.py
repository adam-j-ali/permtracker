#!/usr/bin/env python3
"""How to join an immigration court hearing by video or phone, court by court: perm_docs['eoir_hearing_links'].

WHAT IT IS. The Justice Department's Executive Office for Immigration Review (EOIR) lists, on one page, every
immigration judge's Webex hearing room and the access code for joining a hearing by phone, under each immigration court
("Find an Immigration Court and Access Internet-Based Hearings", its State-Based Immigration Court Directory). This
reads that page and stores, for each court, each judge's name as EOIR prints it, the judge's Webex link and access code,
EOIR's one dial-in number for every telephonic hearing, the day EOIR says it updated the page and the Eastern day it
was read here. The court pages (/immigration-courts/[court]) show it under "Join a hearing by video or phone".

DISCOVERED, NEVER BUILT. The page's address is read from EOIR's home page (HOME), from the link whose words are "Access
Internet-Based Hearings" (read Dec 21 2026: https://www.justice.gov/eoir/find-immigration-court-and-access-internet-
based-hearings). www.justice.gov's robots.txt lets every user agent read both and asks for ten seconds between requests
(Crawl-delay: 10), so the reads are CRAWL_DELAY_S apart; lib_gov_data.fetch asks robots.txt first. Since Dec 27 2026
the page the home page links is empty, and the directory is on the other page its menu names (moved_to).

WHAT EACH FIELD MEANS (the page as read Dec 21 2026, EOIR's "Updated December 18, 2026").
- A court is an <h3> under a state's <h2>, followed by a table headed "Judge Name", "Internet-Based Hearing Link" and
  "Access Code (Telephonic)*". The alphabetized directory above it (four columns, no court) isn't read.
- A judge's name is the first cell as EOIR prints it, with EOIR's judge code in brackets at its end ("Bradly P. Duvall
  (BYD)") kept apart as `code`, and what EOIR adds after a spaced dash ("Currently detailed as a Temporary Appellate
  Immigration Judge") as `note`. An Assistant Chief Immigration Judge supervising the court is listed at each court with
  the title ("ACIJ Irene C. Feldman").
- A link is kept only when it opens a room on EOIR's own Webex (https://eoir.webex.com/meet/<room>). EOIR writes some
  without a scheme ("//eoir.webex.com/...") or over http; those are the same room and are kept over https. Anything
  else is dropped and named in the run's note, so no page ever links somewhere EOIR's Webex isn't.
- An access code is the third cell's digits, its groups as EOIR prints them (a dash read as a space).
- The dial-in number is the one the page names for every telephonic hearing ("dialing 1-415-527-5035").

WHICH COURT IS WHICH. The site's court pages are EOIR's base cities, by code, from EOIR's case file
(ingest_eoir_courts.py). COURT_CODES gives each court this page names its base city codes, matched by name and street
address in the case file's own court tables (tblLookupBaseCity and tblLookupHloc, the Dec 1 2026 file). An old code at
the same address as a court (Portland's POR beside POO) shares its judges; a court the map doesn't know is stored with
no code, so no page shows it, and the run records `partial` naming it, for someone to add.

THE CHECK. A page that no longer reads as the directory (fewer than MIN_COURTS courts or MIN_ROWS judges, under
MIN_LINK_SHARE of them with a kept link, or no dial-in number) writes nothing, keeps the last good document and records
a failure.

Usage:
    python3 scripts/ingest_eoir_hearing_links.py                         # read EOIR's page and store it
    python3 scripts/ingest_eoir_hearing_links.py --dry-run               # read it and print, write nothing
    python3 scripts/ingest_eoir_hearing_links.py --dry-run --file page.html   # a saved copy of the page
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import re
import sys
import time
import urllib.parse
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402
from lib_db import Database, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402

SCRIPT = "ingest_eoir_hearing_links.py"
DATASET = "eoir-hearing-links"
DOC = "eoir_hearing_links"
HOME = "https://www.justice.gov/eoir"
HOST = "https://www.justice.gov"
# The words of the home page's link to the directory.
LINK_WORDS = "access internet-based hearings"
#: The same words in the link's own address: EOIR's home page names the link "Find an Immigration Court" (Dec 21 2026),
#: and only its address says what it holds.
LINK_SLUG = "access-internet-based-hearings"
#: And in the address of any EOIR page that holds the directory.
HEARINGS_SLUG = "internet-based-hearings"
CRAWL_DELAY_S = 10
# Read every day; three days without a good read is a source gone quiet.
MAX_AGE_DAYS = 3

MIN_COURTS = 50          # 75 on Dec 21 2026
MIN_ROWS = 500           # 911 judges' rows across the courts on Dec 21 2026
MIN_LINK_SHARE = 0.9     # every row had a link EOIR's Webex opens on Dec 21 2026

WEBEX_HOST = "eoir.webex.com"
ROOM = re.compile(r"/meet/[A-Za-z0-9._-]+")
ACCESS_CODE = re.compile(r"\d+(?: \d+)+|\d{7,}")
DIAL_IN = re.compile(r"dialing\s+(1-\d{3}-\d{3}-\d{4})", re.I)
UPDATED = re.compile(r"Updated\s+([A-Z][a-z]+ \d{1,2}, \d{4})")
# EOIR's code at a name's end, as the page writes it: "(BYD)", and its slips "(BJD" and "((DCH)".
JUDGE_CODE = re.compile(r"^(.*?)\s*\(+\s*([A-Z][A-Z0-9]{1,3})\s*\)?$")
# A note after a spaced dash: "Kelly Johnson (KJN) - Currently detailed as a Temporary Appellate Immigration Judge".
JUDGE_NOTE = re.compile(r"\s+[-–—]\s+")
# Zero-width marks EOIR's page carries inside names, links and codes (read Dec 21 2026).
INVISIBLE = dict.fromkeys(map(ord, "​‌‍⁠﻿"), None)

# EOIR's court name on the page, as norm() reads it, to the base city codes in EOIR's case file. Each was matched by
# the court's name and street address in the case file's tblLookupBaseCity and tblLookupHloc (the Dec 1 2026 file).
COURT_CODES: dict[str, tuple[str, ...]] = {
    "Eloy Immigration Court": ("ELO",),
    "Florence Immigration Court": ("FLO",),
    "Phoenix Immigration Court": ("PHO",),
    "Tucson Immigration Court": ("TUC",),
    "Adelanto Immigration Court": ("ADL",),
    "Concord Immigration Court": ("CCC",),
    "Imperial Immigration Court": ("IMP",),
    # 300 N. Los Angeles St., Room 4330: NLA, and the retired LAD at the same room.
    "Los Angeles - N. Los Angeles Street Immigration Court": ("NLA", "LAD"),
    "Los Angeles - West Los Angeles Immigration Court": ("WLA",),
    "Los Angeles - Van Nuys Boulevard Immigration Court": ("VNS",),
    "Otay Mesa Immigration Court": ("OTM",),
    "Sacramento Immigration Court": ("SMO",),
    "San Diego Immigration Court": ("SND",),
    "Santa Ana Immigration Court": ("SNC",),
    "Aurora Immigration Court": ("AUR",),
    "Denver Immigration Court": ("DEN",),
    "Hartford Immigration Court": ("HAR",),
    "Miami Immigration Court": ("MIA",),
    "Miami Krome (Detained) Immigration Court": ("KRO",),
    "Orlando Immigration Court": ("ORL",),
    "Atlanta - Ted Turner Drive Immigration Court": ("ATD",),
    "Atlanta - W. Peachtree Street Immigration Court": ("ATL",),
    "Stewart Immigration Court": ("SDC",),
    "Honolulu Immigration Court": ("HON",),
    "Chicago Immigration Court": ("CHI",),
    "Indianapolis Immigration Court": ("INP",),
    "Baton Rouge Immigration Court": ("BTR",),
    "LaSalle Immigration Court": ("JNA",),
    "New Orleans Immigration Court": ("NOL",),
    "Oakdale Immigration Court": ("OAK",),
    "Baltimore Immigration Court": ("BAL",),
    "Hyattsville Immigration Court": ("HYA",),
    "Boston Immigration Court": ("BOS",),
    # 150 Apollo Drive: LOW and CHE.
    "Chelmsford Immigration Court": ("LOW", "CHE"),
    "Detroit Immigration Court": ("DET",),
    "Fort Snelling Immigration Court": ("BLM",),
    "Kansas City Immigration Court": ("KAN",),
    "Omaha Immigration Court": ("OMA",),
    "Las Vegas Immigration Court": ("LVG",),
    "Elizabeth Immigration Court": ("ELZ",),
    "Newark Immigration Court": ("NEW",),
    "Otero Immigration Court": ("OTO",),
    "Buffalo Immigration Court": ("BUF",),
    "New York - Broadway Immigration Court": ("NYB",),
    "New York - Federal Plaza Immigration Court": ("NYC",),
    "New York - Varick Immigration Court": ("NYV",),
    "Ulster Immigration Court": ("ULS",),
    "Charlotte Immigration Court": ("CHL",),
    "Saipan Immigration Court": ("SAI",),
    "Cleveland Immigration Court": ("CLE",),
    # 1220 SW 3rd Avenue: POO and POR.
    "Portland Immigration Court": ("POO", "POR"),
    "Philadelphia Immigration Court": ("PHI",),
    "Guaynabo Immigration Court": ("SAJ",),
    "Memphis Immigration Court": ("MEM",),
    # Louisville's hearings are the Memphis court's: its judges show at Memphis and at the retired Louisville code.
    "Memphis Immigration Court - Louisville": ("MEM", "LOU"),
    "Conroe Immigration Court": ("CIC",),
    "Dallas Immigration Court": ("DAL",),
    "El Paso Immigration Court": ("ELP",),
    "El Paso SPC Immigration Court": ("EPD",),
    "Fort Worth Immigration Adjudication Center": ("FTW",),
    "Harlingen Immigration Court": ("HLG",),
    "Houston - Jefferson Street Immigration Court": ("HOU",),
    "Houston - Greenspoint Park Immigration Court": ("HGP",),
    "Houston - S. Gessner Road Immigration Court": ("HSG",),
    "Laredo Immigration Court": ("LRO",),
    "Pearsall Immigration Court": ("PSD",),
    # 27991 Buena Vista Blvd: PIS and PEP.
    "Port Isabel Immigration Court": ("PIS", "PEP"),
    "San Antonio Immigration Court": ("SNA",),
    "Salt Lake City Immigration Court": ("SLC",),
    # 7619 Little River Turnpike: WAS and ANN.
    "Annandale Immigration Court": ("WAS", "ANN"),
    "Falls Church Immigration Adjudication Center": ("FCI",),
    "Richmond Immigration Adjudication Center": ("RIC",),
    "Sterling Immigration Court": ("STE",),
    "Seattle Immigration Court": ("SEA",),
    "Tacoma Immigration Court": ("TAC",),
}


class Refusal(Exception):
    """A page or a result that must not be written, with the reason."""


def norm(text: str) -> str:
    """A name for comparing: letters and digits only, so a dash, a space or capitals aren't a difference."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


CODES_BY_NAME = {norm(name): codes for name, codes in COURT_CODES.items()}


def clean(text: str) -> str:
    """A cell's words: no zero-width marks, one space between words."""
    return re.sub(r"\s+", " ", html.unescape(text).translate(INVISIBLE)).strip()


def webex_link(href: str | None) -> str | None:
    """The Webex room `href` opens, over https, when it is a room on EOIR's own Webex; None for anything else."""
    if not href:
        return None
    raw = href.translate(INVISIBLE).strip()
    if raw.startswith("//"):
        raw = "https:" + raw
    parts = urllib.parse.urlsplit(raw)
    if parts.scheme not in ("http", "https") or (parts.hostname or "") != WEBEX_HOST or parts.port is not None:
        return None
    if parts.username or parts.password or parts.query or parts.fragment:
        return None
    path = parts.path.rstrip("/")
    if not ROOM.fullmatch(path):
        return None
    return f"https://{WEBEX_HOST}{path}"


def access_code(text: str) -> str | None:
    """The phone access code's digits in EOIR's groups ("2827 224 8972"); a dash between groups reads as a space."""
    digits = clean(text.replace("-", " "))
    return digits if ACCESS_CODE.fullmatch(digits) else None


def judge_name(text: str) -> tuple[str, str | None, str | None]:
    """EOIR's printed name, the judge code in brackets at its end and a note after a spaced dash, apart:
    ("Kelly Johnson", "KJN", "Currently detailed as a Temporary Appellate Immigration Judge")."""
    name, *rest = JUDGE_NOTE.split(clean(text), maxsplit=1)
    note = rest[0].strip() if rest and rest[0].strip() else None
    got = JUDGE_CODE.match(name)
    return (got.group(1).strip(), got.group(2), note) if got else (name, None, note)


def long_day(text: str) -> str | None:
    """ "December 18, 2026" as 2026-12-18; None when it isn't a real day."""
    try:
        return dt.datetime.strptime(text, "%B %d, %Y").date().isoformat()
    except ValueError:
        return None


class Directory(HTMLParser):
    """Every table on the page with the state (<h2>) and court (<h3>, and its link) above it, cell by cell."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tables: list[dict] = []
        self.state = ""
        self._heading: str | None = None
        self._heading_text: list[str] = []
        self._heading_href: str | None = None
        self.court = ""
        self.court_href: str | None = None
        self._table: dict | None = None
        self._row: list[dict] | None = None
        self._cell: dict | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        href = dict(attrs).get("href")
        if tag in ("h2", "h3") and self._table is None:
            self._heading, self._heading_text, self._heading_href = tag, [], None
        elif tag == "a" and self._heading and href and self._heading_href is None:
            self._heading_href = href
        elif tag == "table":
            self._table = {"state": self.state, "court": self.court, "court_href": self.court_href, "rows": []}
        elif tag == "tr" and self._table is not None:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = {"text": [], "hrefs": []}
        elif tag == "a" and self._cell is not None and href:
            self._cell["hrefs"].append(href)
        elif tag == "br" and self._cell is not None:
            self._cell["text"].append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag == self._heading:
            text = clean("".join(self._heading_text))
            if tag == "h2":
                self.state, self.court, self.court_href = text, "", None
            else:
                self.court, self.court_href = text, self._heading_href
            self._heading = None
        elif tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append({"text": clean("".join(self._cell["text"])), "hrefs": self._cell["hrefs"]})
            self._cell = None
        elif tag == "tr" and self._row is not None and self._table is not None:
            self._table["rows"].append(self._row)
            self._row = None
        elif tag == "table" and self._table is not None:
            self.tables.append(self._table)
            self._table = None

    def handle_data(self, data: str) -> None:
        if self._cell is not None:
            self._cell["text"].append(data)
        elif self._heading:
            self._heading_text.append(data)


def is_court_table(rows: list[list[dict]]) -> bool:
    """A court's table: three columns headed by the judge's name, the hearing link and the access code."""
    if not rows or len(rows[0]) != 3:
        return False
    head = [c["text"].lower() for c in rows[0]]
    return head[0].startswith("judge") and "link" in head[1] and "code" in head[2]


def parse(page: str) -> dict:
    """The directory as stored, before the day it was read: courts with their judges, the dial-in number, EOIR's own
    updated day, and what was dropped. Raises Refusal when the page no longer reads as the directory."""
    d = Directory()
    d.feed(page)
    d.close()
    text = clean(re.sub(r"<[^>]+>", " ", page))
    dial = DIAL_IN.search(text)
    if not dial:
        raise Refusal("the page no longer names a dial-in number for telephonic hearings")
    updated = UPDATED.search(text)
    courts: list[dict] = []
    dropped: list[str] = []
    rows_read = linked = 0
    for table in d.tables:
        if not is_court_table(table["rows"]):
            continue
        if not table["court"]:
            raise Refusal("a judges' table with no court heading above it")
        judges = []
        for cells in table["rows"][1:]:
            if len(cells) != 3 or not cells[0]["text"]:
                continue
            name, code, note = judge_name(cells[0]["text"])
            link = webex_link(cells[1]["hrefs"][0] if cells[1]["hrefs"] else None)
            phone = access_code(cells[2]["text"])
            rows_read += 1
            if link is None:
                dropped.append(f"{table['court']}: {name}'s link {(cells[1]['hrefs'] or [cells[1]['text']])[0]!r}")
            else:
                linked += 1
            if link is None and phone is None:
                continue
            judges.append({"name": name, "code": code, "note": note, "link": link, "access_code": phone})
        href = table["court_href"]
        page_url = (href if href.startswith("http") else f"{HOST}{href}") if href else None
        codes = CODES_BY_NAME.get(norm(table["court"]), ())
        courts.append({"name": table["court"], "state": table["state"], "page": page_url, "codes": list(codes),
                       "judges": judges})
    if len(courts) < MIN_COURTS:
        raise Refusal(f"{len(courts)} courts on the page, under {MIN_COURTS}: it no longer reads as the directory")
    if rows_read < MIN_ROWS:
        raise Refusal(f"{rows_read} judges' rows on the page, under {MIN_ROWS}")
    if linked < MIN_LINK_SHARE * rows_read:
        raise Refusal(f"{linked} of {rows_read} rows link EOIR's Webex, under {MIN_LINK_SHARE:.0%}")
    return {
        "updated": long_day(updated.group(1)) if updated else None,
        "dial_in": dial.group(1),
        "courts": courts,
        "unmatched": [c["name"] for c in courts if not c["codes"]],
        "dropped": dropped,
        "rows": rows_read,
    }


def directory_url(home: str) -> str:
    """The directory's address, from the link on EOIR's home page whose words, or whose own address, say it."""
    found = set()
    for href, words in re.findall(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', home, re.S):
        if LINK_WORDS in clean(re.sub(r"<[^>]+>", " ", words)).lower() or LINK_SLUG in href.lower():
            href = urllib.parse.urljoin(HOME + "/", href.replace("&amp;", "&"))
            parts = urllib.parse.urlsplit(href)
            # Only an EOIR page on justice.gov over https is fetched or shown as the source: a home page that linked
            # elsewhere would otherwise send this read, and the court pages' source link, wherever it pointed.
            if parts.scheme != "https" or parts.hostname != "www.justice.gov" or parts.username or parts.password:
                raise Refusal(f"EOIR's home page links the hearing directory off justice.gov: {href[:120]}")
            found.add(href)
    if len(found) != 1:
        raise Refusal(f"EOIR's home page links {len(found)} pages for internet-based hearings, not one: "
                      f"{sorted(found)[:3]}")
    return found.pop()


def moved_to(page: str, url: str) -> str | None:
    """The other EOIR page an emptied directory page names in its own links, or None: no such page, more than one, or a
    page that still holds the hearing rooms."""
    if WEBEX_HOST in page:
        return None
    links = {urllib.parse.urldefrag(urllib.parse.urljoin(url, href)).url for href in re.findall(r'<a\b[^>]*href="([^"]+)"', page)}
    pages = {link for link in links if link.startswith(HOME + "/") and HEARINGS_SLUG in link} - {url}
    return pages.pop() if len(pages) == 1 else None


def note_for(doc: dict) -> str:
    judges = sum(len(c["judges"]) for c in doc["courts"])
    note = f"{len(doc['courts'])} courts, {judges} judges' rows; EOIR updated {doc['updated'] or 'on a day it does not say'}"
    if doc["unmatched"]:
        note += f"; courts with no base city code: {', '.join(doc['unmatched'])}"
    if doc["dropped"]:
        note += f"; {len(doc['dropped'])} links not on EOIR's Webex left out: {'; '.join(doc['dropped'][:3])}"
    return note


def run(page: str, *, source: str, db, read_on: str, started: float, dry_run: bool = False) -> int:
    """Parse `page` and store it in `db` (nothing on a dry run). Returns the exit code."""
    writes = db is not None and not dry_run
    try:
        parsed = parse(page)
    except Refusal as exc:
        log(f"REFUSED: {exc}")
        if writes:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    doc = {"read_on": read_on, "source": source, **{k: parsed[k] for k in ("updated", "dial_in", "courts", "unmatched")}}
    note = note_for(parsed)
    log(note)
    for court in doc["courts"]:
        log(f"  {court['name']} ({', '.join(court['codes']) or 'no code'}): {len(court['judges'])} judges")
    if not writes:
        return 0
    write_doc(db, DOC, doc)
    stamp_freshness(db, DATASET, as_of=read_on, source=source, cadence="Daily", note=note[:500],
                    max_age_days=MAX_AGE_DAYS)
    rows = sum(len(c["judges"]) for c in doc["courts"])
    if not record_run(db, SCRIPT, status="partial" if doc["unmatched"] else "ok", rows_written=rows,
                      note=note[:300], started_at=started):
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and print; write nothing")
    ap.add_argument("--file", help="a saved copy of the directory page (dry runs only)")
    args = ap.parse_args(argv)
    if args.file and not args.dry_run:
        ap.error("--file only with --dry-run: a saved copy must never be stored as today's read")
    started = time.time()
    db = None if args.dry_run else Database()
    read_on = today_et().isoformat()
    try:
        if args.file:
            return run(Path(args.file).read_text(encoding="utf-8"), source=args.file, db=None, read_on=read_on,
                       started=started, dry_run=True)
        url = directory_url(fetch(HOME).decode("utf-8", errors="replace"))
        log(f"EOIR's hearing directory: {url}")
        time.sleep(CRAWL_DELAY_S)
        page = fetch(url, referer=HOME).decode("utf-8", errors="replace")
        if moved := moved_to(page, url):
            log(f"that page is empty; its menu names {moved}")
            time.sleep(CRAWL_DELAY_S)
            url, page = moved, fetch(moved, referer=url).decode("utf-8", errors="replace")
        return run(page, source=url, db=db, read_on=read_on, started=started, dry_run=args.dry_run)
    except Refusal as exc:
        log(f"REFUSED: {exc}")
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())

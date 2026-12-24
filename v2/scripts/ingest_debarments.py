#!/usr/bin/env python3
"""DOL's debarment lists: who may not file, and until when.

Two primary sources, both public, read as published:

  * OFLC's "Program Debarments" PDF at
    https://www.dol.gov/agencies/eta/foreign-labor/program-debarments
    (the page URL serves the PDF). It carries one table per program: the
    Permanent Labor Certification list (PERM employers, attorneys and
    agents), the H-2A list and the H-2B list. Each row is an entity, its
    type, its location, the debarment's start and end, the violation and,
    for PERM, the CFR citation. The PDF prints no "as of" date; its own
    modification stamp is the freshest thing it says about itself, so that
    is what the page shows.
  * The Wage and Hour Division's H-1B debarment page at
    https://www.dol.gov/agencies/whd/immigration/h1b/debarment, an HTML
    table (employer, address, willful violator, "M/D/YYYY to M/D/YYYY")
    with its own "effective as of" line.

WHY. On Sep 8 2026 DOL's Inspector General announced the suspension of one
employer's PERM filings, and the question people brought to this site was
who else. A debarment is the formal, dated answer to that question, and it
was not on this site.

RULES. The row is the record: nothing is inferred, and the violation text
is DOL's. A row keeps its identity by (program, entity, start date), so a
list that drops an entry after its end date leaves our row in place with
its end date, which is the honest history. The run writes nothing when a
source could not be read and stamps freshness only when both sources
answered. `www.dol.gov` answers GitHub's runners with a full browser header
set and refuses many residential addresses, so the parser is tested on
fixtures rather than on the live fetch.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import io
import re
import sys
import time
import urllib.request

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import lib_dol_records as dol  # noqa: E402
from lib_db import Database, query_dicts, query_rows, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_slugs import slugify  # noqa: E402
from lib_days import today_et  # noqa: E402 - the scripts folder is on the path

OFLC_URL = "https://www.dol.gov/agencies/eta/foreign-labor/program-debarments"
WHD_URL = "https://www.dol.gov/agencies/whd/immigration/h1b/debarment"
DATASET = "debarments"
SCRIPT = "ingest_debarments.py"

HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 12_6) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/128.0 Safari/537.36"),
    "Accept": "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Ch-Ua": '"Chromium";v="128", "Not;A=Brand";v="24"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"macOS"',
}

PROGRAM_HEADINGS = {
    "Permanent Labor Certification Debarment List": "perm",
    "H-2A Labor Certification Debarment List": "h2a",
    "H-2B Labor Certification Debarment List": "h2b",
}

MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"], 1)}


def log(msg: str) -> None:
    print(msg, flush=True)


def fetch(url: str, retries: int = 4) -> bytes:
    delay = 20
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:  # type: ignore[attr-defined]
            if attempt == retries:
                raise
            log(f"  HTTP {e.code} (attempt {attempt}/{retries}); waiting {delay}s")
            time.sleep(delay)
            delay *= 3
    raise RuntimeError("unreachable")


# ---------------------------------------------------------------------------
# Dates, in the two shapes the two sources use
# ---------------------------------------------------------------------------

def parse_long_date(text: str) -> str | None:
    """'May 29, 2025' -> '2025-05-29'; anything else -> None. DOL types these by hand, so its stray commas and full
    stops read as the spaces they stand for ('August 30. 2027', 'September 28 2027', 'July,10, 2030')."""
    m = re.match(r"^\s*([A-Za-z]+)[.,\s]+(\d{1,2})[.,\s]+(\d{4})\s*$", text or "")
    if not m:
        return None
    mon = MONTHS.get(m.group(1).lower())
    if not mon:
        return None
    return f"{m.group(3)}-{mon:02d}-{int(m.group(2)):02d}"


# What a debarment DOL marks "Permanent" ends on: no day ever reaches it. The site shows the word (src/lib/debarred.ts).
PERMANENT = "9999-12-31"


def oflc_period(start: str, end: str) -> tuple[str | None, str | None]:
    """A row's first and last day from its two date cells. DOL prints "Permanent" in the end column, or in the start
    column with nothing after it: such a bar ends on PERMANENT, and starts on '' when the list gives no start day."""
    words = [start.strip().lower(), end.strip().lower()]
    if words[1] == "permanent" and (not words[0] or parse_long_date(start)):
        return parse_long_date(start) or "", PERMANENT
    if words == ["permanent", ""]:
        return "", PERMANENT
    return parse_long_date(start), parse_long_date(end)


def parse_short_date(text: str) -> str | None:
    """'5/12/2025' -> '2025-05-12'."""
    m = re.match(r"^\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*$", text or "")
    if not m:
        return None
    return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"


def parse_whd_period(text: str) -> tuple[str | None, str | None]:
    """'5/12/2025 to 5/11/2027' -> ('2025-05-12', '2027-05-11')."""
    parts = re.split(r"\s+(?:to|-|through)\s+", (text or "").strip(), maxsplit=1)
    if len(parts) != 2:
        return (None, None)
    return (parse_short_date(parts[0]), parse_short_date(parts[1]))


# ---------------------------------------------------------------------------
# OFLC PDF: one table per program, continued across pages
# ---------------------------------------------------------------------------

def clean(cell) -> str:
    return re.sub(r"\s+", " ", (cell or "")).strip()


def parse_oflc_pages(pages: list[dict], unread: set[str] | None = None) -> list[dict]:
    """Fold the PDF's pages into rows. A program with a row we couldn't read joins `unread`.

    `pages` is a list of {"text": str, "tables": [[[cell, ...], ...], ...]},
    which is exactly what pdfplumber yields per page and what the test hands
    in. The program in force is the last program heading seen in page order,
    read from the page TEXT (the heading is a merged cell in the table on
    the page it starts and absent on continuation pages). A row counts when
    its fourth and fifth cells parse as dates; header rows, blank spacer
    rows and the merged heading rows fail that test and are skipped, which
    is the whole filter.
    """
    program: str | None = None
    out: list[dict] = []
    for page in pages:
        text = page.get("text") or ""
        # A page can open a new list part-way down; take the LAST heading on
        # the page for rows after it, but rows before it belong to the
        # previous program. Split the page text at each heading and use the
        # table order, which follows text order in this document.
        headings = [(text.find(h), key) for h, key in PROGRAM_HEADINGS.items() if h in text]
        headings.sort()
        tables = page.get("tables") or []
        # A page holding k headings and t tables: when t > k, the first t - k
        # tables are the tail of the previous list (the real PDF's page 4 is
        # six H-2A rows, then the H-2B heading and its table), and the rest
        # take the headings in order. When t <= k the tables take headings
        # in order and any surplus heading has no rows on this page.
        lead = max(0, len(tables) - len(headings))
        table_programs: list[str | None] = []
        for i, _table in enumerate(tables):
            if headings and i >= lead:
                program = headings[i - lead][1]
            table_programs.append(program)
        for table, prog in zip(tables, table_programs):
            if prog is None:
                continue
            for row in table:
                cells = [clean(c) for c in row]
                if len(cells) < 5:
                    continue
                start, end = oflc_period(cells[3], cells[4])
                if start is None or not end or not cells[0]:
                    # The list's title and its column names aren't rows; anything else is one DOL printed that we
                    # couldn't read.
                    if cells[0] and "debarment list" not in cells[0].lower() and "debarment" not in cells[3].lower():
                        log(f"::warning::OFLC {prog}: a row skipped, its dates would not parse: {cells[3][:40]!r} to {cells[4][:40]!r}")
                        if unread is not None:
                            unread.add(prog)
                    continue
                out.append({
                    "program": prog,
                    "entity": cells[0].rstrip("*").strip(),
                    "entity_type": cells[1] or None,
                    "location": cells[2] or None,
                    "start_date": start,
                    "end_date": end,
                    "violation": cells[5] if len(cells) > 5 and cells[5] else None,
                    "citation": cells[6] if len(cells) > 6 and cells[6] else None,
                    "source_url": OFLC_URL,
                })
    return out


def read_pdf(data: bytes) -> tuple[list[dict], str | None]:
    """The PDF's pages in the shape parse_oflc_pages takes, plus its modification date."""
    import pdfplumber  # imported here so the parser tests need no PDF library
    pages = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            pages.append({"text": page.extract_text() or "", "tables": page.extract_tables() or []})
        meta = pdf.metadata or {}
    mod = str(meta.get("ModDate") or meta.get("CreationDate") or "")
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", mod)
    return pages, (f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else None)


# ---------------------------------------------------------------------------
# WHD H-1B page: one HTML table
# ---------------------------------------------------------------------------

def parse_whd_html(page: str, unread: set[str] | None = None) -> tuple[list[dict], str | None]:
    """Rows from the H-1B debarment table and the page's own effective date. "h1b" joins `unread` when a row was skipped."""
    text = html.unescape(page)
    eff = re.search(r"effective as of\s+([A-Za-z]+ \d{1,2}, \d{4})", text, re.I)
    effective = parse_long_date(eff.group(1)) if eff else None
    out: list[dict] = []
    # COUNT WHAT IS DROPPED. A row whose period will not parse is skipped, and
    # skipping it silently is how a date-format change on DOL's page becomes a
    # shrinking list that still logs "N rows" and reads as healthy. Same family
    # as the disclosure load guard: refuse or report on drift, never absorb it.
    dropped: list[str] = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        cells = [re.sub(r"<[^>]+>", " ", c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S | re.I)]
        cells = [re.sub(r"\s+", " ", c).strip() for c in cells]
        if len(cells) < 4:
            continue
        # A header row reaches here too, and it is not a drop worth reporting.
        if cells[0].lower().startswith(("employer", "name")):
            continue
        start, end = parse_whd_period(cells[3])
        if not start or not end or not cells[0]:
            dropped.append(f"{cells[0][:40]!r} period={cells[3][:40]!r}")
            continue
        out.append({
            "program": "h1b",
            "entity": cells[0],
            "entity_type": "Employer",
            "location": cells[1] or None,
            "start_date": start,
            "end_date": end,
            "violation": "Willful violator" if cells[2].lower().startswith("y") else None,
            "citation": None,
            "source_url": WHD_URL,
        })
    if dropped:
        if unread is not None:
            unread.add("h1b")
        log(f"::warning::WHD: {len(dropped)} row(s) skipped, period would not parse")
        for d in dropped[:10]:
            log(f"    dropped: {d}")
    return out, effective


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

DDL = [
    """CREATE TABLE IF NOT EXISTS debarments (
        program TEXT NOT NULL,
        entity TEXT NOT NULL,
        entity_slug TEXT NOT NULL,
        entity_type TEXT,
        location TEXT,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        violation TEXT,
        citation TEXT,
        source_url TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        PRIMARY KEY (program, entity, start_date))""",
    "CREATE INDEX IF NOT EXISTS debarments_slug ON debarments (entity_slug)",
    "CREATE INDEX IF NOT EXISTS debarments_end ON debarments (end_date)",
]


def ensure_first_seen(db: Database) -> None:
    """The day a debarment first reached this site's table (Nov 1 2026), for the evening news check. Rows
    held before the column existed get 0, which reads as "before the record": never news."""
    cols = {r["name"] for r in query_dicts(db, "PRAGMA table_info(debarments)", [])}
    if "first_seen_at" not in cols:
        db.execute("ALTER TABLE debarments ADD COLUMN first_seen_at INTEGER")
        db.execute("UPDATE debarments SET first_seen_at = 0 WHERE first_seen_at IS NULL")
    # The day a debarment still in force came off the site because DOL's lists had stopped carrying it (take_down);
    # NULL otherwise. No page and no search shows a row that has one (src/lib/db/debarments.ts, recordSets.ts).
    if "off_list_since" not in cols:
        db.execute("ALTER TABLE debarments ADD COLUMN off_list_since TEXT")
    # The first day a read of DOL's lists missed it; NULL once a list carries it again.
    if "missed_on" not in cols:
        db.execute("ALTER TABLE debarments ADD COLUMN missed_on TEXT")


def write(db: Database, rows: list[dict]) -> int:
    for ddl in DDL:
        db.execute(ddl)
    ensure_first_seen(db)
    now = int(time.time() * 1000)
    n = 0
    for r in rows:
        # An upsert, so a row already held keeps the day it was first seen.
        db.execute(
            "INSERT INTO debarments (program, entity, entity_slug, entity_type, location, "
            "start_date, end_date, violation, citation, source_url, fetched_at, first_seen_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (program, entity, start_date) DO UPDATE SET entity_slug = excluded.entity_slug, "
            "entity_type = excluded.entity_type, location = excluded.location, end_date = excluded.end_date, "
            "violation = excluded.violation, citation = excluded.citation, source_url = excluded.source_url, "
            "fetched_at = excluded.fetched_at, off_list_since = NULL, missed_on = NULL",
            [r["program"], r["entity"], slugify(r["entity"]), r["entity_type"], r["location"],
             r["start_date"], r["end_date"], r["violation"], r["citation"], r["source_url"], now, now])
        n += 1
    return n


# Which pages print a debarment, and when they must be rebuilt.
# ---------------------------------------------------------------------------
#
# `/perm-employers/[slug]` and `/perm-attorneys/[slug]` keep a render for 30 days and print each debarment with its
# phase (upcoming, in force, ended) as of the day they rendered. So a page is rebuilt when a debarment it shows is new
# or changed, and when one starts or ends: the phase turns with no change in the lists.

# The fields a page prints; a row whose fields differ from the held copy is a change.
SHOWN = ("entity_slug", "entity_type", "location", "end_date", "violation", "citation")
# A start or an end this many days back still refreshes its pages, so a missed run or two is made up.
PHASE_DAYS = 3
# The suffixes src/lib/db/debarments.ts (debarmentsForSlug) strips from a page's slug before matching.
SUFFIX = re.compile(r"-(llc|inc|corp|corporation|co|ltd|lp|llp|pc|pllc)$", re.I)
# A page whose stem is shorter shows no debarment at all (the same file's guard against "acme" claiming strangers).
MIN_STEM = 8


def held_rows(db: Database) -> dict[tuple[str, str, str], dict]:
    """The rows the table holds now, by key, before this run writes: what the change is measured against."""
    if not db.scalar("SELECT name FROM sqlite_master WHERE type='table' AND name='debarments'"):
        return {}
    ensure_first_seen(db)
    cols = ", ".join(("program", "entity", "start_date", "off_list_since", *SHOWN))
    return {(r["program"], r["entity"], r["start_date"]): r
            for r in query_dicts(db, f"SELECT {cols} FROM debarments", [])}


def moved_entities(held: dict[tuple[str, str, str], dict], rows: list[dict], today: dt.date) -> list[str]:
    """The entity slugs whose pages must be rebuilt: a debarment new or changed in this load (under its old slug and
    its new one), or one that started or ended in the last PHASE_DAYS days, held or new."""
    out: set[str] = set()
    for r in rows:
        row = {**r, "entity_slug": slugify(r["entity"])}
        old = held.get((r["program"], r["entity"], r["start_date"]))
        if old is None or old.get("off_list_since") or any(str(old.get(k) or "") != str(row.get(k) or "") for k in SHOWN):
            out.add(row["entity_slug"])
            if old is not None:
                out.add(str(old["entity_slug"]))
    since = today - dt.timedelta(days=PHASE_DAYS)

    def turned(day: str | None, after: int = 0) -> bool:
        try:
            d = dt.date.fromisoformat(str(day)) + dt.timedelta(days=after)
        except (ValueError, OverflowError):  # no start day given, or a permanent one, which never ends
            return False
        return since < d <= today

    every = [*held.values(), *({**r, "entity_slug": slugify(r["entity"])} for r in rows)]
    for r in every:
        # In force from its start date; ended the day after its end date (debarments.ts, phase()).
        if turned(r.get("start_date")) or turned(r.get("end_date"), after=1):
            out.add(str(r["entity_slug"]))
    return sorted(s for s in out if s)


def gone_rows(held: dict[tuple[str, str, str], dict], rows: list[dict], today: dt.date) -> list[tuple[str, str, str]]:
    """The held debarments still in force, or yet to start, that DOL's lists no longer carry, by key. DOL lifted or
    corrected them, or our reading of the list lost one. One already taken down isn't counted again, and one whose end
    date has passed is history, which DOL drops itself."""
    now = {(r["program"], r["entity"], r["start_date"]) for r in rows}
    return sorted(k for k, r in held.items()
                  if k not in now and not r.get("off_list_since") and str(r.get("end_date") or "") >= today.isoformat())


# The most debarments of one program DOL takes back between two reads. More than this gone at once is a reading that
# lost part of a list, so nothing is taken down and a person looks.
MOST_LIFTED = 3


def take_down(db: Database, gone: list[tuple[str, str, str]], unread: set[str],
              today: dt.date) -> dict[str, list[tuple[str, str, str]]]:
    """Takes the debarments DOL no longer lists off the site once reads on two different days agree, so no page names
    someone DOL doesn't. The row stays, and comes back by itself the day a list carries it again (write). A program
    whose list had a row we couldn't read (`unread`), or that lost more than MOST_LIFTED at once, is in doubt: nothing
    of it is touched. The keys come back as "down", "waiting" (the first read that missed them) and "doubt"."""
    out: dict[str, list[tuple[str, str, str]]] = {"down": [], "waiting": [], "doubt": []}
    where = "WHERE program = ? AND entity = ? AND start_date = ?"
    for program in sorted({k[0] for k in gone}):
        keys = [k for k in gone if k[0] == program]
        if program in unread or len(keys) > MOST_LIFTED:
            out["doubt"] += keys
            continue
        for key in keys:
            missed = db.scalar(f"SELECT missed_on FROM debarments {where}", list(key))
            if missed and str(missed) < today.isoformat():
                db.execute(f"UPDATE debarments SET off_list_since = ? {where}", [today.isoformat(), *key])
                out["down"].append(key)
            else:
                db.execute(f"UPDATE debarments SET missed_on = COALESCE(missed_on, ?) {where}", [today.isoformat(), *key])
                out["waiting"].append(key)
    return out


def shows(page_slug: str, entity_slug: str) -> bool:
    """Whether a page prints this debarment: debarmentsForSlug's rule, line for line."""
    stem = SUFFIX.sub("", page_slug)
    if len(stem) < MIN_STEM:
        return False
    return entity_slug.startswith(stem) or entity_slug == page_slug


def debarment_pages(db: Database, entity_slugs: list[str]) -> tuple[list[str], list[str]]:
    """(employer page slugs, attorney page slugs) that print a debarment of these entities. A page shares its first
    MIN_STEM characters with every entity it shows, so each entity reads one slug range from each page table, on its
    primary key."""
    employers: set[str] = set()
    attorneys: set[str] = set()
    # A table not built yet is skipped, never an error: its pages don't exist either.
    others = [t for t in ("perm_live_only_index", "employer_other_index")
              if query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [t])]
    for e in entity_slugs:
        if len(e) < MIN_STEM:
            continue
        lo, hi = e[:MIN_STEM], e[:MIN_STEM - 1] + chr(ord(e[MIN_STEM - 1]) + 1)
        for kind, slug in query_rows(db, "SELECT kind, slug FROM perm_entities WHERE kind IN ('employer', 'attorney') "
                                         "AND slug >= ? AND slug < ?", [lo, hi]):
            if shows(str(slug), e):
                (attorneys if kind == "attorney" else employers).add(str(slug))
        # The live-only employers and the employers with no PERM page are /perm-employers pages too.
        for table in others:
            found = query_rows(db, f"SELECT slug FROM {table} WHERE slug >= ? AND slug < ?", [lo, hi])
            employers.update(str(s) for (s,) in found if shows(str(s), e))
    return sorted(employers), sorted(attorneys)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--pdf", help="parse a saved OFLC PDF instead of fetching")
    ap.add_argument("--html", help="parse a saved WHD page instead of fetching")
    ap.add_argument("--dry-run", action="store_true", help="parse and report, write nothing")
    args = ap.parse_args()

    t0 = time.time()
    pdf_bytes = open(args.pdf, "rb").read() if args.pdf else fetch(OFLC_URL)
    pages, pdf_date = read_pdf(pdf_bytes)
    unread: set[str] = set()
    oflc = parse_oflc_pages(pages, unread)
    log(f"OFLC PDF: {len(pages)} pages, {len(oflc)} rows "
        f"({', '.join(f'{p}={sum(1 for r in oflc if r['program'] == p)}' for p in ('perm', 'h2a', 'h2b'))}), "
        f"modified {pdf_date}")
    if len(oflc) < 10:
        raise SystemExit(f"FATAL: {len(oflc)} OFLC rows; the layout has changed or the fetch was refused")

    whd_page = open(args.html, encoding="utf-8").read() if args.html else fetch(WHD_URL).decode("utf-8", "replace")
    whd, effective = parse_whd_html(whd_page, unread)
    log(f"WHD H-1B page: {len(whd)} rows, effective {effective}")
    if len(whd) < 1:
        raise SystemExit("FATAL: 0 H-1B rows; the table layout has changed or the fetch was refused")

    rows = oflc + whd
    if args.dry_run:
        for r in rows[:5]:
            log(f"  {r['program']:4} {r['entity'][:40]:40} {r['start_date']} to {r['end_date']}  {r['violation'] or ''}")
        return 0

    db = Database()
    before = int(db.scalar("SELECT COUNT(*) FROM debarments") or 0) if db.scalar(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='debarments'") else 0
    held = held_rows(db)
    n = write(db, rows)
    today = today_et()
    gone = gone_rows(held, rows, today)
    for program, _, start in gone:
        log(f"a {program} debarment from {start} hasn't ended and is no longer on DOL's list")
    lifted = take_down(db, gone, unread, today)
    after = int(db.scalar("SELECT COUNT(*) FROM debarments") or 0)
    as_of = today.isoformat()
    # The employer and law firm pages that print a debarment that's new, changed, or started or ended this week.
    moved = moved_entities(held, rows, today)
    moved = sorted({*moved, *(str(held[k]["entity_slug"]) for k in lifted["down"])})
    employers, attorneys = debarment_pages(db, moved)
    refreshed = dol.refresh_pages(employers, "debarments", attorneys=attorneys)
    doc = {"asOf": as_of, "pdfDate": pdf_date, "h1bEffective": effective,
           "counts": {p: sum(1 for r in rows if r["program"] == p) for p in ("perm", "h1b", "h2a", "h2b")},
           "sources": {"oflc": OFLC_URL, "whd": WHD_URL}}
    write_doc(db, "debarments_summary", doc)
    # `as_of` is the day this run confirmed the lists, not the PDF's own
    # date: OFLC's document can legitimately go months without a change, and
    # a budget on ITS date would trip on a healthy ingest. The document's date
    # and the H-1B page's effective date are in the summary doc and the note.
    stamp_freshness(db, DATASET, source="dol.gov OFLC program debarments PDF + WHD H-1B page",
                    cadence="daily", note=f"OFLC document modified {pdf_date}; H-1B list effective {effective}",
                    max_age_days=10)
    note = (f"{len(oflc)} OFLC + {len(whd)} H-1B rows; table {before} -> {after}; {len(moved)} moved or turned "
            f"({len(employers)} employer, {len(attorneys)} attorney pages); {refreshed}; {time.time() - t0:.0f}s")
    for kind, says in (("waiting", "missing from DOL's list today, off the site if the next day's read agrees"),
                       ("down", "no longer on DOL's list, taken off the site"),
                       ("doubt", "in force here and not read from DOL's list: open the lists, the parser may have lost a part")):
        if lifted[kind]:
            note = f"{len(lifted[kind])} {says}; {note}"
    if unread:
        note = f"a row we couldn't read on the {', '.join(sorted(unread))} list, so it isn't on the site: see the log; {note}"
    # Printed and not read, stored and not shown, or in doubt, is a run someone hears about: partial, with the reason.
    record_run(db, SCRIPT, status="partial" if unread or lifted["doubt"] or dol.refresh_refused(refreshed) else "ok", rows_written=n, note=note)
    log(f"wrote {n} rows; table {before} -> {after}; freshness {as_of}; {refreshed}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""USCIS's employment-based I-485 pending inventory, the queue position for an
adjustment-of-status application, read from USCIS's own monthly workbook.

Suppressed cells: USCIS replaces any cell holding 1-10 applications with the
letter `D`. Rather than resolve each to a guess, the `D` count is kept and the
answer is a range (low counts every suppressed cell as 1, high as 10), so the
uncertainty is part of the answer instead of a footnote under it.

SHAPE OF THE WORKBOOK, all of it verified by reading rather than assumed:
- One sheet per country, plus a separate `India (EB2 EB3)` sheet, because
  India's EB2/EB3 backlog sits in priority-date years 2006-2015 while every
  other sheet covers 2017-2026. A parser that assumes one year range silently
  drops the largest backlog in the system.
- Row 2 carries `As of <Month> <D>, <YYYY>`; that is the authoritative date.
- Row 3 is the header: country, category, visa status, priority-date MONTH,
  then one column per priority-date YEAR ("Prior Years" first).
- Cells are counts, or `D`.
- Two real statuses: `Awaiting Availability` (no visa number yet) and
  `Available` (number available, awaiting adjudication). Both are pending and
  both sit ahead of a later priority date, so both are stored and the
  distinction is kept rather than summed away at ingest.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import time
import zipfile
from typing import NamedTuple

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_gov_data import USCIS_CRAWL_DELAY_S, fetch, iter_rows, log, read_shared_strings  # noqa: E402
from lib_db import Database, note_pages_changed, query_rows, read_doc, record_run, stamp_freshness, write_doc  # noqa: E402

# The full listing, not the landing page: the bare data page shows only the ten
# newest items, and the quarterly performance files can push every monthly
# inventory off it. `items_per_page=100` is the page's own control.
DATA_PAGE = ("https://www.uscis.gov/tools/reports-and-studies/"
             "immigration-and-citizenship-data?items_per_page=100")
HOST = "https://www.uscis.gov"

MONTHS = {m: i + 1 for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July",
     "August", "September", "October", "November", "December"])}

# USCIS puts the authoritative code in parentheses at the end of every
# category label - "(EB2)", "(EW3)", "(CRW)". Read THAT, rather than matching
# the prose around it. The first version matched prose and mapped
# "3rd Preference Category Other Worker (EW3)" to EB3, because the pattern
# said "Other Workers" and the sheet says "Other Worker": 130 EW3 cells
# overwrote EB3 cells on the primary key. The code in the parentheses cannot
# drift like that.
#
# The four EB5 set-asides all print "(EB5)" and ARE distinct visa pools with
# their own allocations and cutoffs, so those alone need the prose, and it is
# read from the set-aside name rather than guessed.
EB5_SET_ASIDE = [
    (re.compile(r"Rural", re.I), "EB5R"),
    (re.compile(r"High Unemployment", re.I), "EB5HU"),
    (re.compile(r"Infrastructure", re.I), "EB5I"),
    (re.compile(r"Unreserved", re.I), "EB5U"),
]
KNOWN_CODES = {"EB1", "EB2", "EB3", "EW3", "EB4", "CRW", "EB5"}


def category_of(label: str) -> str | None:
    m = re.search(r"\(([A-Z0-9]{2,4})\)\s*$", label.strip())
    if not m:
        return None
    code = m.group(1).upper()
    if code not in KNOWN_CODES:
        # Loud rather than silent: an unrecognised code means USCIS added a
        # category, and dropping it quietly is how a backlog goes missing.
        raise SystemExit(f"unknown I-485 category code {code!r} in {label!r}")
    if code == "EB5":
        for rx, short in EB5_SET_ASIDE:
            if rx.search(label):
                return short
    return code


class Listed(NamedTuple):
    """One workbook on USCIS's data page: its address, the month its name says, and the day USCIS posted it (ISO)."""
    url: str
    label: str
    posted: str | None


# One listed file, from its link to the day printed under it ("December 01, 2026", USCIS's own words for the day).
_LISTED = re.compile(
    # Two spellings on the same page: `eb_inventory_july_2026_v1.0.xlsx` and `eb_inventory_march_2026.xlsx`. The
    # version suffix is optional.
    r'href="(/sites/default/files/document/data/eb_inventory_([a-z]+)_(\d{4})(?:_v[\d.]+)?\.xlsx)"'
    r'(?:(?!href=).)*?(?:<time[^>]*>\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*</time>|(?=href=)|\Z)', re.I | re.S)


def printed_day(text: str | None) -> str | None:
    """A day as USCIS prints it ("December 01, 2026"), ISO, or None."""
    try:
        return dt.datetime.strptime(text or "", "%B %d, %Y").date().isoformat()
    except ValueError:
        return None


def listed_workbooks(html: str) -> list[Listed]:
    """Every inventory workbook the page's HTML lists, one a month, oldest first."""
    seen: dict[tuple[int, int], Listed] = {}
    for path, month, year, posted in _LISTED.findall(html):
        ym = (int(year), MONTHS.get(month.capitalize(), 0))
        seen[ym] = Listed(HOST + path, f"{ym[0]}-{ym[1]:02d}", printed_day(posted))
    return [seen[ym] for ym in sorted(seen)]


def discover_workbooks() -> list[Listed]:
    """EVERY eb_inventory file the page currently lists, oldest first.

    Deliberately not just the newest. USCIS carries only the recent few
    releases and keeps no archive, so a month we fail to capture is gone
    permanently - and month-over-month movement in the backlog is the whole
    reason to store snapshots at all. Taking every listed month each run
    means a failed or skipped run is repaired by the next one instead of
    leaving a hole. Re-ingesting a month already held costs one request and
    rewrites identical rows.

    Discovered, never constructed: USCIS moves these between paths, and a
    guessed URL returns a styled 404 that reads exactly like a dead link.
    """
    found = listed_workbooks(fetch(DATA_PAGE).decode("utf8", "ignore"))
    if not found:
        raise SystemExit("no eb_inventory link on the USCIS data page")
    log(f"  {len(found)} month(s) listed: {', '.join(w.label for w in found)}")
    return found


def rows_from(z: zipfile.ZipFile, shared: list[str], sheet_path: str,
              sheet_country: str = "") -> tuple[str | None, list[dict]]:
    rows = list(iter_rows(z, sheet_path, shared))
    as_of = None
    for r in rows[:6]:
        m = re.match(r"As of ([A-Za-z]+) (\d{1,2}), (\d{4})",
                     str(r.get(0, "")).strip())
        if m:
            as_of = dt.date(int(m.group(3)), MONTHS[m.group(1)],
                            int(m.group(2))).isoformat()
            break

    header = next((r for r in rows if r.get(0) == "Country Of Chargeability"), None)
    if header is None:
        return as_of, []
    # Year columns start at index 4. "Prior Years" is stored as 'prior' so it
    # sorts before every real year and is never mistaken for one.
    years: dict[int, str] = {}
    for col, label in sorted(header.items()):
        if col < 4:
            continue
        text = str(label)
        m = re.search(r"(\d{4})", text)
        years[col] = m.group(1) if m else "prior"

    out: list[dict] = []
    for r in rows:
        cat_label = str(r.get(1, ""))
        if "Preference" not in cat_label or cat_label == "Preference Category":
            continue
        cat = category_of(cat_label)
        month = MONTHS.get(str(r.get(3, "")).strip())
        if not cat or not month:
            continue
        status = "available" if str(r.get(2, "")).strip() == "Available" else "awaiting"
        # USCIS left a row's country cell blank in October 2026 (China's sheet, 15 EB-3 applications): the sheet
        # names the country ("India (EB2 EB3)" is India), so a blank cell takes it rather than storing no country.
        country = str(r.get(0, "")).strip() or sheet_country
        for col, year in years.items():
            cell = str(r.get(col, "")).strip()
            if cell == "":
                continue
            if cell.upper() == "D":
                out.append({"country": country, "category": cat, "status": status,
                            "pd_year": year, "pd_month": month,
                            "count": 0, "suppressed": 1})
            else:
                try:
                    n = int(float(cell))
                except ValueError:
                    continue
                if n == 0:
                    continue
                out.append({"country": country, "category": cat, "status": status,
                            "pd_year": year, "pd_month": month,
                            "count": n, "suppressed": 0})
    return as_of, out


# USCIS keeps only its recent releases, so older months are read from the
# Internet Archive's copies of the same files, at the same address. USCIS's
# robots.txt allows /document/, and the Archive has no robots rule; the Archive
# is asked through lib_warn's spaced, backed-off reader.
#
# The files sit in two folders and carry two kinds of name (the Archive's own
# index, read Oct 28 2026): /document/data/eb_inventory_<month>_<year>.xlsx
# from April 2024, sometimes with a reissue date after it, and
# /document/reports/eb_inventory_<mmddyyyy>.xlsx (Feb 2024) beside
# eb_inventory_<month>_<year>_<mmddyy>.xlsx (Mar to Aug 2024). A month may be
# written whole or by its first three letters.
ARCHIVE_PREFIXES = (
    "www.uscis.gov/sites/default/files/document/data/eb_inventory",
    "www.uscis.gov/sites/default/files/document/reports/eb_inventory",
)
ARCHIVE_NAME = r"^eb_inventory_.+\.xlsx$"
# The file names already loaded, so a dated name (whose month only the
# workbook says) is asked for once, not on every daily run.
LOADED_DOC = "i485_archive_files"
# The day USCIS posted each count, by the day it counted: {"posted": {"2026-11-09": "2026-12-01"}}. A month USCIS stops
# listing keeps its day.
RELEASES_DOC = "i485_releases"
_MONTH_ABBR = {m[:3].lower(): n for m, n in MONTHS.items()}


def name_month(name: str) -> tuple[int, int] | None:
    """(year, month) a file's name says it covers, or None when only the workbook says."""
    m = re.search(r"eb_inventory_([a-z]+)_(\d{4})", name, re.I)
    if not m:
        return None
    month = _MONTH_ABBR.get(m.group(1)[:3].lower(), 0)
    return (int(m.group(2)), month) if month else None


def name_date(name: str) -> str | None:
    """The day in a dated name (eb_inventory_02222024.xlsx), ISO, or None."""
    m = re.search(r"eb_inventory_(\d{2})(\d{2})(\d{4})\b", name, re.I)
    return f"{m.group(3)}-{m.group(1)}-{m.group(2)}" if m else None


def archive_workbooks(held: set[str], loaded: set[str] | frozenset[str] = frozenset()) -> list[tuple[str, str]]:
    """Every inventory workbook the Archive captured that isn't held yet, oldest first, as (url, label).

    `held` is months as YYYY-MM; `loaded` is file names already read. A month-named
    file is skipped when its month is held. A dated file says its month only inside
    the workbook, so it's skipped once its name was loaded. Two files for one month
    (a reissue, as April 2024's) are both read, the later name last, so its rows are
    kept. A name that fits neither form is logged, never silently dropped.
    """
    from lib_warn import archive_index

    out: list[tuple[str, str, str]] = []  # (sort key, label, url)
    seen: set[str] = set()
    for prefix in ARCHIVE_PREFIXES:
        for url in archive_index(prefix, ARCHIVE_NAME):
            name = url.rsplit("/", 1)[-1]
            if name.lower() in seen:
                continue
            seen.add(name.lower())
            ym = name_month(name)
            day = name_date(name)
            if ym:
                label = f"{ym[0]}-{ym[1]:02d}"
                if label not in held:
                    out.append((f"{label}-00 {name}", label, url))
            elif day:
                if name not in loaded:
                    out.append((f"{day[:7]}-01 {name}", f"published {day}", url))
            else:
                log(f"  can't tell which month {name} covers; skipped")
    return [(url, label) for _, label, url in sorted(out)]


def store(db: Database, as_of: str, records: list[dict]) -> int:
    """Replace one as-of wholesale. Idempotent, and it REFUSES on loss."""
    db.execute("DELETE FROM i485_inventory WHERE as_of = ?", [as_of])
    B = 300
    for i in range(0, len(records), B):
        chunk = records[i:i + B]
        vals = ",".join(["(?,?,?,?,?,?,?,?)"] * len(chunk))
        args: list = []
        for r in chunk:
            args += [as_of, r["country"], r["category"], r["status"],
                     r["pd_year"], r["pd_month"], r["count"], r["suppressed"]]
        db.execute(f"INSERT OR REPLACE INTO i485_inventory VALUES {vals}", args)
    n = int(db.scalar("SELECT count(*) FROM i485_inventory WHERE as_of = ?",
                      [as_of]) or 0)
    # Parsed must equal stored. A primary-key collision is otherwise silent:
    # INSERT OR REPLACE overwrites happily and the only evidence is a count
    # smaller than what was read. That is exactly how the four EB5 set-asides
    # and then 130 EW3 cells went missing on the first two runs.
    if n != len(records):
        raise SystemExit(
            f"REFUSING {as_of}: parsed {len(records):,} cells but stored "
            f"{n:,} - {len(records) - n:,} collided on the primary key")
    return n


def parse_workbook(blob: bytes) -> tuple[str | None, list[dict]]:
    tmp = pathlib.Path("/tmp/eb_inventory.xlsx")
    tmp.write_bytes(blob)
    z = zipfile.ZipFile(tmp)
    shared = read_shared_strings(z)
    names = re.findall(r'<sheet name="([^"]+)"',
                       z.read("xl/workbook.xml").decode("utf8", "ignore"))
    as_of: str | None = None
    records: list[dict] = []
    for i, name in enumerate(names[:12], start=1):
        if "How to Read" in name:
            continue
        path = f"xl/worksheets/sheet{i}.xml"
        if path not in z.namelist():
            continue
        sheet_asof, rows = rows_from(z, shared, path, name.split(" (")[0].strip())
        if rows:
            as_of = as_of or sheet_asof
            records.extend(rows)
    return as_of, records


def posted_days(db: Database) -> dict[str, str]:
    """The day USCIS posted each count, by the day it counted."""
    return dict((read_doc(db, RELEASES_DOC) or {}).get("posted", {}))


# A category smaller than this swings on a few hundred cases, so it's never called short.
SHORT_FLOOR = 1_000


def short_counts(by_release: dict[str, dict[str, int]]) -> dict[str, list[dict]]:
    """The releases where USCIS printed under half of a category's cases beside the release before and the one after
    (the newest has only the one before): its file left most of them out, and nothing moved. October 2026 printed 2,798
    EB-4 cases, between 47,372 and 69,054. A total from such a release is never compared with another."""
    days = sorted(by_release)
    out: dict[str, list[dict]] = {}
    for i, day in enumerate(days[1:], start=1):
        before = by_release[days[i - 1]]
        after = by_release[days[i + 1]] if i + 1 < len(days) else None
        for category, was in sorted(before.items()):
            now = by_release[day].get(category, 0)
            if was >= SHORT_FLOOR and now * 2 < was and (after is None or now * 2 < after.get(category, 0)):
                out.setdefault(day, []).append({"category": category, "count": now, "before": was})
    return out


def store_releases(db: Database, posted: dict[str, str]) -> None:
    """Add this run's posting days to the ones held, and mark the releases whose file came short. The first day seen for
    a count stands: a file USCIS corrects later carries the correction's day, and the question is when it came out."""
    by_release: dict[str, dict[str, int]] = {}
    for as_of, category, n in query_rows(db, "SELECT as_of, category, sum(count) FROM i485_inventory GROUP BY as_of, category"):
        by_release.setdefault(str(as_of), {})[str(category)] = int(n or 0)
    write_doc(db, RELEASES_DOC, {"posted": {**posted, **posted_days(db)}, "short": short_counts(by_release)})


def table_fingerprint(db: Database) -> tuple:
    """What the pages print, summed: a load that changes any of it changes this."""
    table = query_rows(db, "SELECT count(*), coalesce(sum(count), 0), coalesce(sum(suppressed), 0), max(as_of) "
                           "FROM i485_inventory")[0]
    return (*(str(v) for v in table), json.dumps(read_doc(db, RELEASES_DOC), sort_keys=True))


def note_if_changed(db: Database, before: tuple) -> bool:
    """Tell the job when the table moved, so it expires the inventory's pages (/api/revalidate-i485) only after a load
    that changed what they print (Dec 2 2026: the November release sat in the table for hours while the queue position
    page printed October's)."""
    changed = table_fingerprint(db) != before
    if changed:
        note_pages_changed("the I-485 inventory")
    return changed


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--archive", action="store_true",
                    help="load months USCIS no longer lists, from the Internet Archive's copies")
    args = ap.parse_args()
    db = Database()
    db.execute("""CREATE TABLE IF NOT EXISTS i485_inventory (
        as_of TEXT NOT NULL, country TEXT NOT NULL, category TEXT NOT NULL,
        status TEXT NOT NULL, pd_year TEXT NOT NULL, pd_month INTEGER NOT NULL,
        count INTEGER NOT NULL, suppressed INTEGER NOT NULL,
        PRIMARY KEY (as_of, country, category, status, pd_year, pd_month))""")
    db.execute("""CREATE INDEX IF NOT EXISTS i485_lookup
        ON i485_inventory (country, category, as_of, pd_year, pd_month)""")

    # Rows stored with no country before the parser took the sheet's (October 2026's China row) are dropped; the run
    # below stores them again under their country.
    db.execute("DELETE FROM i485_inventory WHERE country = ''")
    before = table_fingerprint(db)
    if args.archive:
        rc = load_archive(db)
        note_if_changed(db, before)
        return rc

    newest_as_of, newest_total, newest_sup = None, 0, 0
    posted: dict[str, str] = {}
    for book in discover_workbooks():
        log(f"  {book.label}: fetching")
        as_of, records = parse_workbook(fetch(book.url, referer=DATA_PAGE))
        if not records or not as_of:
            log("    parsed nothing, skipping")
            continue
        n = store(db, as_of, records)
        total = sum(r["count"] for r in records)
        sup = sum(r["suppressed"] for r in records)
        log(f"    as of {as_of}: {n:,} cells, {total:,} applications, "
            f"{sup:,} suppressed")
        newest_as_of, newest_total, newest_sup = as_of, total, sup
        if book.posted:
            posted[as_of] = book.posted
        time.sleep(USCIS_CRAWL_DELAY_S)

    if not newest_as_of:
        raise SystemExit("stored nothing - refusing to report success")
    store_releases(db, posted)
    if newest_as_of not in posted_days(db):
        log(f"  WARNING: USCIS's page printed no day beside the {newest_as_of} count; the site leaves its posting day out")

    log("  HISTORY held:")
    for as_of, n in query_rows(db, "SELECT as_of, sum(count) FROM i485_inventory GROUP BY as_of ORDER BY as_of"):
        log(f"    {as_of}  {int(n):>8,} applications")

    # Via the shared helper: this script CREATE'd data_freshness with 6 columns
    # and INSERTed 6 VALUES into the live 7-column table (missing max_age_days),
    # which errors at runtime - and the workflow has never once run to expose
    # it. The budget is the slowest USCIS has actually been, plus a little:
    # it posts each month's count 20 to 96 days after the date it covers, in
    # batches (Feb, Mar and Apr 2026 all went up Jun 4 to 10), so on Jun 3
    # 2026 the newest count anywhere was Jan 2's, 152 days old. A 45-day
    # budget warned on most mornings for a source doing nothing unusual
    # (measured from USCIS's data page, Oct 4 2026). Our own ingest dying is
    # caught by the runs check, not by this.
    stamp_freshness(
        db, "i485-inventory", as_of=newest_as_of,
        source="USCIS employment-based I-485 inventory (uscis.gov)",
        cadence="Monthly",
        note=f"{newest_total:,} pending applications; "
             f"{newest_sup:,} cells suppressed by USCIS",
        max_age_days=160,
    )
    record_run(db, "ingest_i485_inventory.py", status="ok",
               rows_written=newest_total, note=f"as of {newest_as_of}")
    if note_if_changed(db, before):
        log("  the inventory changed: its pages refresh")
    return 0


def load_archive(db: Database) -> int:
    """The months USCIS no longer lists, each from the Archive's copy.

    History only: it never stamps freshness, which describes the newest month
    USCIS lists, and its runs are recorded under their own name. A month the
    Archive won't serve, or its whole list (it refuses for long stretches), is
    named and left for the next run, and the run is still ok: that's the
    Archive, not us. A copy
    that parses to nothing is ours to look at, and marks the run partial.
    """
    from lib_warn import archive_copy, is_xlsx

    started = time.time()
    held = {str(a)[:7] for (a,) in query_rows(db, "SELECT DISTINCT as_of FROM i485_inventory")}
    files = set((read_doc(db, LOADED_DOC) or {}).get("files", []))
    loaded: list[str] = []
    refused: list[str] = []
    broken: list[str] = []
    try:
        books = archive_workbooks(held, files)
    except OSError as exc:
        log(f"  the Archive's list of USCIS's files: {exc}")
        refused.append("its list of USCIS's files")
        books = []
    for url, label in books:
        try:
            copy = archive_copy(url, accept=is_xlsx)
        except (LookupError, OSError) as exc:
            log(f"  {label}: no usable copy ({exc})")
            refused.append(label)
            continue
        as_of, records = parse_workbook(copy.data)
        if not records or not as_of:
            log(f"  {label}: the copy captured {copy.captured} parsed to nothing")
            broken.append(label)
            continue
        n = store(db, as_of, records)
        log(f"  {label}: as of {as_of}, {n:,} cells, {sum(r['count'] for r in records):,} applications "
            f"(the Archive's copy of {copy.captured})")
        loaded.append(as_of)
        files.add(url.rsplit("/", 1)[-1])
        write_doc(db, LOADED_DOC, {"files": sorted(files)})
    note = f"{len(loaded)} month(s) from the Internet Archive"
    if refused:
        note += f"; the Archive didn't serve {', '.join(dict.fromkeys(refused))}, asked again next run"
    if broken:
        note += f"; parsed to nothing: {', '.join(dict.fromkeys(broken))}"
    log(f"  {note}")
    record_run(db, "ingest_i485_inventory.py --archive", status="partial" if broken else "ok",
               rows_written=len(loaded), note=note, started_at=started)
    return 0


if __name__ == "__main__":
    sys.exit(main())

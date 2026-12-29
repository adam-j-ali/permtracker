#!/usr/bin/env python3
"""Refugee admissions by month and nationality, from the State Department's Refugee Processing Center, into
perm_docs['refugee_admissions'].

The Center posts one workbook, renamed with each month's data ("Refugee Admissions Report as of November 30, 2026.xlsx"),
so its address is read off the listing page, never built. Each fiscal year has a tab: a row a nationality, its total and
its twelve months from October, and a Grand Totals row with the year's ceiling. A tab whose nationalities don't add up
to its Grand Totals, month by month, refuses the whole file, and so does a file older than the one already held.

    python3 scripts/ingest_refugee_admissions.py            # read, check, store
    python3 scripts/ingest_refugee_admissions.py --dry-run  # read and check only

Tests: python3 scripts/test_refugee_admissions.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import re
import sys
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_uscis_rfe import xlsx_blocks  # noqa: E402
from lib_db import Database, read_doc, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402
from lib_policy_feed import expire_policy_page

SCRIPT = "ingest_refugee_admissions.py"
CONSULAR_ROUTE = "/api/revalidate-consular"
DOC = "refugee_admissions"
DATASET = "refugee-admissions"
PAGE = "https://www.rpc.state.gov/admissions-and-arrivals/"
# The report is monthly and lands within the following weeks: past this many days without a newer one, say so.
MAX_AGE_DAYS = 100
# How many of the newest fiscal years keep their nationality rows.
NATIONALITY_YEARS = 3
REPORT_LINK = re.compile(r'href="([^"]*Refugee(?:%20| )Admissions(?:%20| )Report[^"]*\.xlsx)"', re.I)
AS_OF = re.compile(r"as of (\d{1,2})-([A-Za-z]+)-(\d{4})", re.I)
MONTHS = ("OCT", "NOV", "DEC", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP")
# Columns of a year's tab: nationality, ceiling, the year's total, then October to September.
NAME, CEILING, TOTAL, FIRST_MONTH = 1, 2, 3, 4


class Refusal(Exception):
    """The workbook isn't the report this reads."""


def report_url(page: str) -> str:
    """The report's address as the listing page links it."""
    found = REPORT_LINK.search(page)
    if not found:
        raise Refusal(f"no Refugee Admissions Report link on {PAGE}")
    return urllib.parse.urljoin(PAGE, urllib.parse.quote(html.unescape(found.group(1)), safe="/:%"))


def number(value: object) -> int:
    text = str(value or "0").replace(",", "").strip()
    return int(float(text or 0))


def as_of_date(cell: str) -> str | None:
    found = AS_OF.search(cell)
    if not found:
        return None
    return dt.datetime.strptime(" ".join(found.groups()), "%d %B %Y").date().isoformat()


def is_number(value: object) -> bool:
    return bool(re.fullmatch(r"\d+(\.0+)?", str(value or "").strip()))


def year_tab(name: str, rows: list[dict[int, str]]) -> tuple[dict, list[tuple[str, int]], str]:
    """One fiscal year's tab: its figures, its nationalities and the day the file says it's as of."""
    as_of = next((d for r in rows if (d := as_of_date(str(r.get(0, ""))))), None)
    head = next((r for r in rows if str(r.get(0, "")).strip() == "Country of Chargeability"), None)
    if not as_of or not head:
        raise Refusal(f"tab {name!r} has no 'as of' line or no header row")
    if [str(head.get(FIRST_MONTH + i, "")).strip().upper() for i in range(12)] != list(MONTHS):
        raise Refusal(f"tab {name!r}: the month columns aren't October to September")
    grand = next((r for r in rows if str(r.get(NAME, "")).strip() == "Grand Totals"), None)
    if grand is None:
        raise Refusal(f"tab {name!r} has no Grand Totals row")
    countries = [
        r for r in rows
        if str(r.get(NAME, "")).strip() and not str(r[NAME]).strip().startswith(("Total", "Grand"))
        and is_number(r.get(TOTAL))
    ]
    months = [sum(number(r.get(FIRST_MONTH + i)) for r in countries) for i in range(12)]
    printed = [number(grand.get(FIRST_MONTH + i)) for i in range(12)]
    total = sum(number(r.get(TOTAL)) for r in countries)
    if total != number(grand.get(TOTAL)) or months != printed or sum(months) != total:
        raise Refusal(f"tab {name!r}: the nationalities add to {total:,} and {months}, its Grand Totals to "
                      f"{number(grand.get(TOTAL)):,} and {printed}")
    ceiling = number(grand.get(CEILING)) or None
    year = {"fy": int(name), "ceiling": ceiling, "total": total, "months": months}
    return year, [(str(r[NAME]).strip(), number(r.get(TOTAL))) for r in countries], as_of


def read_workbook(blob: bytes, url: str) -> dict:
    """The stored document."""
    tabs = [(name, rows) for name, rows in xlsx_blocks(blob) if name.isdigit()]
    if not tabs:
        raise Refusal("no fiscal year tabs")
    read = [year_tab(name, rows) for name, rows in tabs]
    read.sort(key=lambda t: t[0]["fy"], reverse=True)
    as_of = {t[2] for t in read}
    if len(as_of) != 1:
        raise Refusal(f"the tabs say different days: {sorted(as_of)}")
    return {
        "asOf": as_of.pop(),
        "source": url,
        "years": [t[0] for t in read],
        "nationalities": [
            {"fy": t[0]["fy"], "rows": sorted(t[1], key=lambda c: (-c[1], c[0]))}
            for t in read[:NATIONALITY_YEARS]
        ],
    }


def run(read=fetch, db: Database | None = None, dry_run: bool = False, started: float | None = None) -> int:
    url = report_url(read(PAGE).decode("utf-8", errors="replace"))
    log(f"report: {url}")
    doc = read_workbook(read(url), url)
    newest = doc["years"][0]
    note = f"as of {doc['asOf']}: FY{newest['fy']} {newest['total']:,} admitted of a ceiling of {newest['ceiling'] or 0:,}"
    if dry_run:
        log(note)
        return 0
    held = read_doc(db, DOC)
    if held and held.get("asOf", "") > doc["asOf"]:
        raise Refusal(f"the report is as of {doc['asOf']}, older than the {held['asOf']} already held")
    write_doc(db, DOC, doc)
    refreshed = expire_policy_page(log, route=CONSULAR_ROUTE)
    stamp_freshness(db, DATASET, as_of=doc["asOf"], source=PAGE, cadence="Monthly", note=note, max_age_days=MAX_AGE_DAYS)
    if refreshed is False:
        note = f"{note}; the pages' refresh didn't answer 200"
    status = "partial" if refreshed is False else "ok"
    if not record_run(db, SCRIPT, status=status, rows_written=1, note=note, started_at=started):
        log("the run row couldn't be written")
        return 1
    log(note)
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and check the report; write nothing")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    try:
        return run(db=db, dry_run=args.dry_run, started=started)
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())

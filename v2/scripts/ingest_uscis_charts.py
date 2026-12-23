#!/usr/bin/env python3
"""Which visa bulletin chart USCIS accepts for an I-485, month by month: the table `uscis_chart_months`.

WHAT IT IS. The State Department prints two charts a month, Final Action Dates and Dates for Filing. USCIS says on its
own page which one decides whether an adjustment of status can be filed, once for employment-based categories and once
for family-sponsored ones, and the two can differ. The page states the month in force and, about a week after the
bulletin, the next; older months are only links to pictures of the notice. So each month is kept when it's read.

A MONTH HAS A CHART ONLY FROM ITS OWN SENTENCE ("For all employment-based preference categories, you must use the ...
chart in the Department of State Visa Bulletin for December 2026"), the same rule as the site's reader
(src/lib/uscisCharts.ts): one month's notice never stands in for another's. USCIS can change its answer during a month:
the newest reading replaces the older one. A month the page no longer states is never touched.

THE FIRST MONTHS come from the copy of the page kept in the repository since Oct 31 2026 (HELD), so October and
November 2026 are in the table though the page has moved on.

ONE REQUEST A RUN, to www.uscis.gov, whose robots.txt asks for ten seconds between requests; it runs in a job that
makes no other request there.

Usage:
    python3 scripts/ingest_uscis_charts.py             # read and store
    python3 scripts/ingest_uscis_charts.py --dry-run   # read and print; write nothing

Tests: python3 scripts/test_ingest_uscis_charts.py
"""
from __future__ import annotations

import argparse
import html as htmllib
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402
from lib_db import Database, note_pages_changed, query_rows, record_run, run_stmts, stamp_freshness, stmt  # noqa: E402
from lib_gov_data import fetch  # noqa: E402

SCRIPT = "ingest_uscis_charts.py"
DATASET = "uscis-filing-charts"
TABLE = "uscis_chart_months"
PAGE = ("https://www.uscis.gov/green-card/green-card-processes-and-procedures/visa-availability-priority-dates/"
        "adjustment-of-status-filing-charts-from-the-visa-bulletin")
HELD = Path(__file__).resolve().parent.parent / "src/lib/__fixtures__/uscis-aos-filing-charts-2026-10-31.html"
HELD_ON = "2026-10-31"
#: Read daily: a page unread for this long is worth hearing about.
MAX_AGE_DAYS = 5
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
          "December")
NAMES = "|".join(MONTHS)
HEADING = re.compile(rf"USCIS ({NAMES}) (\d{{4}}) Adjustment of Status Filing Charts")
SENTENCE = re.compile(r"For all (employment-based|family-sponsored) preference categories, you must use the "
                      r"(Final Action Dates|Dates for Filing) chart in the Department of State Visa Bulletin for "
                      rf"({NAMES}) (\d{{4}})")
FILING = {"employment-based": "employment", "family-sponsored": "family"}
CHART = {"Final Action Dates": "final", "Dates for Filing": "filing"}
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        month TEXT NOT NULL, filing TEXT NOT NULL, fy INTEGER NOT NULL, chart TEXT NOT NULL, read_on TEXT NOT NULL,
        PRIMARY KEY (month, filing))"""]


class Refusal(Exception):
    """The page isn't what this loader reads; nothing is stored."""


def page_text(html: str) -> str:
    text = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", html)
    text = htmllib.unescape(re.sub(r"<[^>]+>", " ", text))
    return re.sub(r"\s+", " ", text)


def month_key(name: str, year: str) -> str:
    return f"{year}-{MONTHS.index(name) + 1:02d}"


def chart_months(html: str) -> dict[tuple[str, str], str]:
    """{(month, filing): chart} for every month the page heads, each from its own sentence. Refused when the page heads
    no month, when a month it heads has no sentence for either kind, or when it states two charts for one."""
    text = page_text(html)
    months = {month_key(*m) for m in HEADING.findall(text)}
    if not months:
        raise Refusal("the page heads no month's charts")
    out: dict[tuple[str, str], str] = {}
    for kind, chart, name, year in SENTENCE.findall(text):
        key = (month_key(name, year), FILING[kind])
        if key[0] not in months:
            continue
        if out.setdefault(key, CHART[chart]) != CHART[chart]:
            raise Refusal(f"two charts stated for {key[1]} filings in {key[0]}")
    missing = [f"{m} {k}" for m in sorted(months) for k in FILING.values() if (m, k) not in out]
    if missing:
        raise Refusal(f"no chart could be read for {', '.join(missing)}")
    return out


def fiscal_year(month: str) -> int:
    return int(month[:4]) + (1 if int(month[5:]) >= 10 else 0)


def changes(read: dict[tuple[str, str], str], stored: dict[tuple[str, str], str]) -> dict[tuple[str, str], str]:
    return {k: v for k, v in read.items() if stored.get(k) != v}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and print; write nothing")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    today = today_et().isoformat()
    try:
        read = chart_months(fetch(PAGE).decode("utf-8", errors="replace"))
        held = chart_months(HELD.read_text(encoding="utf-8"))
        note = "; ".join(f"{m} {k}: {c}" for (m, k), c in sorted(read.items(), reverse=True))
        print(note, flush=True)
        if db is None:
            return 0
        db.script(DDL)
        stored = {(r[0], r[1]): r[2] for r in query_rows(db, f"SELECT month, filing, chart FROM {TABLE}")}
        # The held copy fills only a month nothing has read.
        new = {k: (c, HELD_ON) for k, c in held.items() if k not in stored}
        new |= {k: (c, today) for k, c in changes(read, stored).items()}
        run_stmts(db, [stmt(
            f"INSERT INTO {TABLE} (month, filing, fy, chart, read_on) VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT (month, filing) DO UPDATE SET chart = excluded.chart, read_on = excluded.read_on",
            [m, k, fiscal_year(m), c, on]) for (m, k), (c, on) in sorted(new.items())])
        if new:
            note_pages_changed(f"filing charts: {', '.join(f'{m} {k}' for m, k in sorted(new))}")
        stamp_freshness(db, DATASET, as_of=today, source=PAGE, cadence="Daily", note=note[:500], max_age_days=MAX_AGE_DAYS)
        return 0 if record_run(db, SCRIPT, status="ok", rows_written=len(new), note=note[:300], started_at=started) else 1
    except Refusal as exc:
        print(f"REFUSED: {exc}", flush=True)
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())

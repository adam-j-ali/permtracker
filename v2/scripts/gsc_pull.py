"""Google Search Console's figures for permtracker.app, kept day by day, and the weekly read of what lost or gained.

Each run reads the last few days whose figures Google calls final (they settle about two to three days late): clicks,
impressions and the average position, by page and by query, into `gsc_pages` and `gsc_queries`. Then it compares the
last seven stored days with the seven before them, page by page, and writes perm_docs['gsc_weekly']: the pages that
lost the most impressions, the ones that gained, and the queries that moved. The morning report reads that document.

Run by permtracker-gsc.timer on the server, the key handed over by systemd (lib_gsc.py). Runs on the Mac too.

Usage:
    python3 scripts/gsc_pull.py                 # the last 4 settled days, then the weekly read
    python3 scripts/gsc_pull.py --days 30       # a backfill
    python3 scripts/gsc_pull.py --dry-run       # read and print counts; no database

Tests: python3 scripts/test_gsc_pull.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_gsc  # noqa: E402
from lib_db import Database, et_today, query_rows, record_run, write_doc  # noqa: E402
from lib_reference import sync_rows  # noqa: E402

SCRIPT = "gsc_pull.py"
#: Google's final figures trail by about this many days.
SETTLE_DAYS = 3
WEEK = 7
#: Google keeps 16 months of figures; so do we (about 3 million rows a year across both tables).
KEEP_DAYS = 490
#: A page counts in the weekly read once it had this many impressions in either week.
MIN_IMPRESSIONS = 100
TOP = 20

DDL = [
    """CREATE TABLE IF NOT EXISTS gsc_pages (
        day TEXT NOT NULL, page TEXT NOT NULL, clicks INTEGER NOT NULL, impressions INTEGER NOT NULL,
        position REAL NOT NULL, PRIMARY KEY (day, page))""",
    """CREATE TABLE IF NOT EXISTS gsc_queries (
        day TEXT NOT NULL, query TEXT NOT NULL, clicks INTEGER NOT NULL, impressions INTEGER NOT NULL,
        position REAL NOT NULL, PRIMARY KEY (day, query))""",
]


def settled_days(today: dt.date, days: int) -> list[str]:
    """The `days` newest days Google has settled, oldest first."""
    last = today - dt.timedelta(days=SETTLE_DAYS)
    return [(last - dt.timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]


def as_rows(day: str, api_rows: list[dict]) -> list[tuple]:
    """The API's rows for one day as (day, key, clicks, impressions, position)."""
    return [(day, r["keys"][0], int(r["clicks"]), int(r["impressions"]), round(float(r["position"]), 2)) for r in api_rows]


def weekly(pages: list[dict], end: str) -> dict:
    """Last seven days against the seven before, by page: what lost the most impressions and what gained."""
    end_day = dt.date.fromisoformat(end)
    this_from = (end_day - dt.timedelta(days=WEEK - 1)).isoformat()
    last_from = (end_day - dt.timedelta(days=2 * WEEK - 1)).isoformat()
    now: dict[str, list[int]] = {}
    before: dict[str, list[int]] = {}
    for r in pages:
        day = str(r["day"])
        if day < last_from or day > end:
            continue
        bucket = now if day >= this_from else before
        got = bucket.setdefault(str(r["page"]), [0, 0])
        got[0] += int(r["impressions"])
        got[1] += int(r["clicks"])
    moves = []
    for page in set(now) | set(before):
        a, b = before.get(page, [0, 0]), now.get(page, [0, 0])
        if max(a[0], b[0]) < MIN_IMPRESSIONS:
            continue
        moves.append({"page": page, "before": a[0], "after": b[0], "change": b[0] - a[0], "clicksBefore": a[1], "clicksAfter": b[1]})
    moves.sort(key=lambda m: m["change"])
    total = lambda d, i: sum(v[i] for v in d.values())  # noqa: E731
    return {
        "week": [this_from, end], "weekBefore": [last_from, (end_day - dt.timedelta(days=WEEK)).isoformat()],
        "impressions": [total(before, 0), total(now, 0)], "clicks": [total(before, 1), total(now, 1)],
        "lost": [m for m in moves if m["change"] < 0][:TOP],
        "gained": [m for m in reversed(moves) if m["change"] > 0][:TOP],
    }


def main(argv: list[str] | None = None, db=None, fetch=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--days", type=int, default=4)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    started = time.time()
    days = settled_days(dt.date.fromisoformat(et_today()), args.days)
    if fetch is None:
        token = lib_gsc.access_token()
        fetch = lambda day, dim: lib_gsc.all_rows(token, day, day, [dim])  # noqa: E731
    read = {day: (as_rows(day, fetch(day, "page")), as_rows(day, fetch(day, "query"))) for day in days}
    for day, (p, q) in read.items():
        print(f"{day}: {len(p):,} pages, {len(q):,} queries, {sum(r[2] for r in p):,} clicks")
    if args.dry_run:
        return 0
    db = db or Database()
    db.script(DDL)
    written = 0
    for day, (p, q) in read.items():
        for table, rows in (("gsc_pages", p), ("gsc_queries", q)):
            key = "page" if table == "gsc_pages" else "query"
            got = sync_rows(db, table, ("day", key), ("day", key, "clicks", "impressions", "position"), rows,
                            scope_sql="day = ?", scope_args=[day])
            written += got["written"] + got["deleted"]
    horizon = (dt.date.fromisoformat(days[-1]) - dt.timedelta(days=KEEP_DAYS)).isoformat()
    for table in ("gsc_pages", "gsc_queries"):
        db.execute(f"DELETE FROM {table} WHERE day < ?", [horizon])
    end = days[-1]
    since = (dt.date.fromisoformat(end) - dt.timedelta(days=2 * WEEK - 1)).isoformat()
    cols = ("day", "page", "clicks", "impressions")
    pages = [dict(zip(cols, r)) for r in query_rows(db, "SELECT day, page, clicks, impressions FROM gsc_pages WHERE day >= ? AND day <= ?", [since, end])]
    doc = {**weekly(pages, end), "computedAt": int(time.time() * 1000)}
    write_doc(db, "gsc_weekly", doc)
    note = (f"{days[0]} to {end}; week {doc['week'][0]} to {end}: {doc['impressions'][1]:,} impressions "
            f"({doc['impressions'][1] - doc['impressions'][0]:+,}), {len(doc['lost'])} pages lost, {len(doc['gained'])} gained")
    print(note)
    record_run(db, SCRIPT, status="ok", rows_written=written, note=note, started_at=started)
    return 0


if __name__ == "__main__":
    sys.exit(main())

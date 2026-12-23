#!/usr/bin/env python3
"""How long DOL takes to approve an H-2A job order (JO-A-300-), measured from our own daily check.

Writes perm_docs['job_order_timing']: percentiles (nearest rank) of the days from filing to approval, over the job
orders whose status our check saw become APPROVED in the last WINDOW_DAYS days, with the count and the days it covers.

WHY NOT THE JOBS FEED. A job order's `accepted_date` in SeasonalJobs is its application's acceptance day: of the H-2A
applications accepted Dec 1 to 20 2026 whose job order the feed also lists, all 3,048 carry the same day on both. DOL
publishes no approval day for a job order, so the change our check saw is the only record of it.

THE DAY. The check reads DOL early in the morning or in the evening, so a change seen before noon Eastern is dated the
day before, the seasonal board's own rule. The filing day is DOL's submittedDate as an Eastern
day (`queue_date`), as the page counts it.

WHAT IT LEAVES OUT. About one approved job order in ten was already approved the first time our check met it: no change
was seen, so it isn't counted, and the page says "whose approval our check saw".

Run by ingest_seasonal_jobs.py after each day's load.

    python3 scripts/build_job_order_timing.py            # rebuild the doc
    python3 scripts/build_job_order_timing.py --dry-run  # read and print only
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_seasonal_timing import percentiles  # noqa: E402
from lib_days import days_between, today_et  # noqa: E402
from lib_db import ET, Database, query_rows, write_doc  # noqa: E402
from lib_flag_serials import queue_date  # noqa: E402

DOC_KEY = "job_order_timing"
WINDOW_DAYS = 30
SLICE_DAYS = 5


def seen_day(ms: int) -> str:
    """The Eastern day a change belongs to: the day before when it was seen before noon."""
    at = dt.datetime.fromtimestamp(ms / 1000, tz=ET)
    return (at.date() - dt.timedelta(days=1 if at.hour < 12 else 0)).isoformat()


def build(db: Database, today: dt.date) -> dict | None:
    """The doc, or None when too few approvals were seen to measure."""
    first_seen: dict[str, tuple[int, str | None]] = {}
    start = today - dt.timedelta(days=WINDOW_DAYS)
    for i in range(0, WINDOW_DAYS + 1, SLICE_DAYS):
        lo, hi = (int(dt.datetime.combine(start + dt.timedelta(days=d), dt.time(), tzinfo=ET).timestamp() * 1000)
                  for d in (i, i + SLICE_DAYS))
        for number, at, filed in query_rows(
            db,
            "SELECT e.case_number, e.changed_at, s.submitted_date FROM seasonal_case_events e "
            "JOIN seasonal_case_status s ON s.case_number = e.case_number "
            "WHERE e.to_status = 'APPROVED' AND e.changed_at >= ? AND e.changed_at < ? "
            "AND e.from_status IS NOT NULL AND e.case_number LIKE 'JO-A-%'",
            [lo, hi],
        ):
            held = first_seen.get(str(number))
            if held is None or int(at) < held[0]:
                first_seen[str(number)] = (int(at), filed)
    hist: dict[int, int] = {}
    days: list[str] = []
    for number, (at, filed) in first_seen.items():
        day = seen_day(at)
        waited = days_between(queue_date(number, filed), day)
        # Filed and approved between midnight and noon is dated the day before its filing: the same day.
        if waited is None or waited < -1:
            continue
        hist[max(0, waited)] = hist.get(max(0, waited), 0) + 1
        days.append(day)
    pct = percentiles(hist)
    if pct is None:
        return None
    return {"asOf": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "from": min(days), "to": max(days),
            "daysToApproval": pct}


def rebuild(db: Database) -> str:
    """Build and store the doc; the note for the run that asked. Too few approvals leaves the last one, which ages out."""
    doc = build(db, today_et())
    if doc is None:
        return "job order timing not rebuilt: too few approvals seen"
    write_doc(db, DOC_KEY, doc)
    return f"job order timing over {doc['daysToApproval']['n']:,} approvals"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--dry-run", action="store_true", help="read and print, write nothing")
    args = ap.parse_args()
    db = Database()
    if args.dry_run:
        print(json.dumps(build(db, today_et()), indent=2))
        return 0
    print(rebuild(db))
    return 0


if __name__ == "__main__":
    sys.exit(main())

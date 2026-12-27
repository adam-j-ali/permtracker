#!/usr/bin/env python3
"""perm_docs['job_order_timing'] on real SQLite: only changes our check saw, dated by the noon rule."""
from __future__ import annotations

import datetime as dt
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_job_order_timing as jot  # noqa: E402
from lib_db import ET  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"{'ok  ' if ok else 'FAIL'} {name}: {got!r}" + ("" if ok else f" (want {want!r})"))
    if not ok:
        FAILED.append(name)


def ms(day: str, hour: int) -> int:
    return int(dt.datetime.fromisoformat(f"{day}T{hour:02d}:30:00").replace(tzinfo=ET).timestamp() * 1000)


def main() -> int:
    check("a morning read belongs to the day before", jot.seen_day(ms("2026-12-16", 5)), "2026-12-15")
    check("an evening read belongs to its own day", jot.seen_day(ms("2026-12-16", 20)), "2026-12-16")

    db = SqliteTurso()
    db.script(["CREATE TABLE seasonal_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, to_status TEXT)",
               "CREATE TABLE seasonal_case_status (case_number TEXT PRIMARY KEY, submitted_date TEXT)"])

    def add(number: str, filed: str, at: int, was: str | None = "IN PROCESS", to: str = "APPROVED") -> None:
        db.execute("INSERT OR IGNORE INTO seasonal_case_status VALUES (?,?)", [number, filed])
        db.execute("INSERT INTO seasonal_case_events VALUES (?,?,?,?)", [number, at, was, to])

    for i in range(49):
        add(f"JO-A-300-26344-{i:06d}", "2026-12-10T14:00:00Z", ms("2026-12-15", 20))
    today = dt.date(2026, 12, 23)
    check("49 approvals are too few", jot.build(db, today), None)
    add("JO-A-300-26349-000001", "2026-12-15T21:00:00Z", ms("2026-12-15", 5))    # dated the day before it was filed
    add("JO-A-300-26344-000000", "2026-12-10", ms("2026-12-20", 20))             # approved again: the first counts
    add("JO-A-300-26344-900000", "2026-12-10", ms("2026-12-16", 20), was=None)    # first met already approved
    add("H-300-26344-900001", "2026-12-10", ms("2026-12-16", 20))                 # an application
    add("JO-A-300-26344-900002", "2026-12-10", ms("2026-12-16", 20), to="DENIED")
    add("JO-A-300-26300-900003", "2026-10-01", ms("2026-11-01", 20))              # before the window
    add("JO-A-300-26344-900004", "2026-12-08", ms("2026-12-15", 20), to=jot.LINKING)  # opened for its application on day 7
    add("JO-A-300-26344-900004", "2026-12-08", ms("2026-12-19", 20), was=jot.LINKING)  # its approval, days later
    add("JO-A-300-26320-900005", "2026-11-16", ms("2026-12-15", 20), was=jot.LINKING)  # opened before the window
    seen: list[dict] = []
    percentiles, jot.percentiles = jot.percentiles, lambda hist: seen.append(hist) or percentiles(hist)
    doc = jot.build(db, today) or {}
    check("each counted once, on the first day it was ready", seen, [{5: 49, 0: 1, 7: 1}])
    check("the days are written", doc.get("daysToReady"), {"n": 51, "p10": 5, "p25": 5, "p50": 5, "p75": 5, "p90": 5})
    check("the days it covers", (doc.get("from"), doc.get("to")), ("2026-12-14", "2026-12-15"))
    print(f"\n{len(FAILED)} failed")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Where the RFIs our sweep watched stand, and how the decided ones ended.

    python3 scripts/test_rfi_path.py

NO NETWORK and no production database: the real SQL in
`ingest_case_status_direct.RFI_PATH_SQL` runs against in-memory SQLite through
`lib_sqlite_shim`. What has to hold:

  1. Only RFIs whose start the sweep saw are counted: one already at an RFI
     during the catch-up (through Aug 29 2026) has no known start and is left out.
  2. Each RFI sits in exactly one place: still at the RFI, replied and waiting,
     or decided (its first final status, so a denial reopened on appeal still
     counts as the denial).
  3. "After the reply" means decided after the case left RFI for review; a case
     withdrawn straight from the RFI is decided but not after a reply.
"""
from __future__ import annotations

import datetime
import pathlib
import sys
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from lib_sqlite_shim import SqliteTurso  # noqa: E402
import ingest_case_status_direct as core  # noqa: E402

FAILS: list[str] = []
ET = ZoneInfo("America/New_York")


def check(label: str, cond: bool, detail: str = "") -> None:
    print(("ok   " if cond else "FAIL ") + label + (f"  ({detail})" if detail and not cond else ""))
    if not cond:
        FAILS.append(label)


def ts(day: str, hour: int = 8) -> int:
    d = datetime.datetime.strptime(day, "%Y-%m-%d").replace(hour=hour, tzinfo=ET)
    return int(d.timestamp() * 1000)


EVENTS_DDL = """CREATE TABLE perm_case_events (
    case_number TEXT NOT NULL, changed_at INTEGER NOT NULL,
    from_status TEXT NOT NULL, to_status TEXT NOT NULL,
    to_final INTEGER NOT NULL, source TEXT NOT NULL,
    PRIMARY KEY (case_number, changed_at))"""

FINAL = {"CERTIFIED", "DENIED", "WITHDRAWN", "CERTIFIED - EXPIRED"}


def seeded(events: list[tuple[str, str, str, str]]) -> SqliteTurso:
    db = SqliteTurso()
    db.conn.execute(EVENTS_DDL)
    for case, day, frm, to in events:
        db.conn.execute(
            "INSERT INTO perm_case_events VALUES (?, ?, ?, ?, ?, ?)",
            [case, ts(day, 8 + len(frm) % 5), frm, to, 1 if to in FINAL else 0, core.SOURCE],
        )
    db.conn.commit()
    return db


def main() -> int:
    db = seeded([
        # Seen during the catch-up: this RFI's start is unknown, so it is left out.
        ("G-1", "2026-08-27", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-1", "2026-09-28", "RFI ISSUED", "ANALYST REVIEW"),
        # The catch-up's last day: the same first read, left out too.
        ("G-8", "2026-08-29", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-8", "2026-09-10", "RFI ISSUED", "ANALYST REVIEW"),
        # The first day that counts.
        ("G-9", "2026-08-30", "ANALYST REVIEW", "RFI ISSUED"),
        # Still at the RFI.
        ("G-2", "2026-09-20", "ANALYST REVIEW", "RFI ISSUED"),
        # Replied, not yet decided.
        ("G-3", "2026-09-01", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-3", "2026-10-02", "RFI ISSUED", "ANALYST REVIEW"),
        # Replied, then certified (and the certification later lapsed).
        ("G-4", "2026-09-01", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-4", "2026-10-02", "RFI ISSUED", "ANALYST REVIEW"),
        ("G-4", "2026-10-06", "ANALYST REVIEW", "CERTIFIED"),
        ("G-4", "2026-10-09", "CERTIFIED", "CERTIFIED - EXPIRED"),
        # Replied, denied, then reopened on reconsideration: still a denial.
        ("G-5", "2026-09-02", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-5", "2026-10-03", "RFI ISSUED", "ANALYST REVIEW"),
        ("G-5", "2026-10-08", "ANALYST REVIEW", "DENIED"),
        ("G-5", "2026-10-12", "DENIED", "RECONSIDERATION APPEALS"),
        # Withdrawn straight from the RFI: decided, but not after a reply.
        ("G-6", "2026-09-03", "ANALYST REVIEW", "RFI ISSUED"),
        ("G-6", "2026-09-15", "RFI ISSUED", "WITHDRAWN"),
        # A case that never had an RFI does not count.
        ("G-7", "2026-09-03", "ANALYST REVIEW", "CERTIFIED"),
    ])
    p = core.rfi_path(db)
    check("a path is computed", p is not None)
    if p is None:
        return 1
    check("the catch-up is left out of the count, and the day after it counts", p["entered"] == 6, str(p))
    check("still at the RFI", p["inRfi"] == 2, str(p))
    check("replied and waiting", p["repliedWaiting"] == 1, str(p))
    check("decided: the first final status counts",
          p["decided"] == {"certified": 1, "denied": 1, "withdrawn": 1, "other": 0}, str(p["decided"]))
    check("after the reply excludes a withdrawal straight from the RFI",
          p["afterReply"] == {"certified": 1, "denied": 1, "withdrawn": 0, "other": 0}, str(p["afterReply"]))
    placed = p["inRfi"] + p["repliedWaiting"] + sum(p["decided"].values())
    check("every RFI sits in exactly one place", placed == p["entered"], f"{placed} of {p['entered']}")
    check("the window starts the day after the catch-up ended", p["since"] == "2026-08-30", str(p["since"]))

    empty = SqliteTurso()
    empty.conn.execute(EVENTS_DDL)
    check("no events, no path", core.rfi_path(empty) is None)

    # Holds: each case by its newest hold, so one released and put back is on hold; and no median from one employer.
    hold, rev = core.HOLD_STATUS, "ANALYST REVIEW"
    day = lambda n: ts("2026-09-10") + n * 86_400_000  # noqa: E731
    batch = [(f"H-{i}", "One Employer", day(0), rev, hold) for i in range(200)]
    off = [(c, e, day(1), hold, rev) for c, e, *_ in batch]
    back = [(c, e, day(14), rev, hold) for c, e, *_ in batch]
    s = core.hold_stays(batch + off, day(60))
    check("one employer's batch gives no median", s["released"] == 200 and s["employers"] == 1 and "p50" not in s, str(s))
    s = core.hold_stays(batch + off + back, day(60))
    check("released and put back is on hold", (s["watched"], s["released"]) == (200, 0), str(s))
    many = [(f"M-{i}", f"Employer {i % 10}", day(0), rev, hold) for i in range(100)]
    s = core.hold_stays(many + [(f"M-{i}", "", day(30 + i % 5), hold, rev) for i in range(60)], day(60))
    check("the median counts the holds still running", s["p50"] == 34, str(s))
    check("holds still running for most give no median", "p50" not in core.hold_stays(
        many + [(f"X-{i}", f"Employer {i % 10}", day(0), rev, hold) for i in range(100)]
        + [(f"M-{i}", "", day(30), hold, rev) for i in range(60)], day(60)))

    print(f"\n{'FAILED: ' + ', '.join(FAILS) if FAILS else 'all passed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

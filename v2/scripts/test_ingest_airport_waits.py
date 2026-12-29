"""Tests for ingest_airport_waits.py: what counts as a wait, how averages are weighted, the clock-change night, a
renamed terminal and an empty answer. Run: python3 scripts/test_ingest_airport_waits.py"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_airport_waits as aw  # noqa: E402
from lib_db import query_rows  # noqa: E402
from lib_local_db import LocalDatabase  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def row(day="2026-12-27", hour=7, terminal="A473", name="Terminal 8", us=(0, 0, 0), non=(0, 0, 0),
        average=0, longest=0, excluded=0) -> dict:
    """One row of CBP's answer. `us` and `non` are (passengers, average, longest)."""
    total = us[0] + non[0]
    return {"SiteId": terminal, "TerminalName": name, "FlightDate": day, "HourRange": f"{hour:02d}00 - {hour + 1:02d}00",
            "FlightCount": 1, "TotalPassengerCount": total, "AverageWait": average, "MaxWait": longest,
            "UsaPassengerCount": us[0], "UsaPassengerAverageWait": us[1], "UsaPassengerMaxWait": us[2],
            "NonUsaPassengerCount": non[0], "NonUsaPassengerAverageWait": non[1], "NonUsaPassengerMaxWait": non[2],
            "Average_0_15_PassengerCount": total - excluded}


def main() -> int:
    only_us = aw.figures(row(us=(50, 10, 20), average=10, longest=20))
    check(only_us["non_pax"] == 0 and only_us["non_sum"] == 0, "no non-US passengers is no wait, never a zero one")
    check(aw.figures(row(us=(100, 9, 9), average=9, longest=9, excluded=10))["measured"] == 90,
          "passengers CBP leaves out of wait reporting aren't in the overall average")
    check(aw.figures(row(non=(10, 5000, 6000), average=5000, longest=6000))["non_pax"] == 0, "an absurd wait isn't counted")

    items = [row(non=(10, 60, 90), average=60, longest=90), row(day="2026-12-20", non=(30, 20, 25), average=20, longest=25)]
    days, hours = aw.summarize(items)
    bucket = hours[("A473", "2026-12", 0, 7)]
    check(bucket["non_sum"] / bucket["non_pax"] == 30, "an hour's average is weighted by passengers, not by days")
    check(bucket["days"] == 2 and bucket["non_max"] == 90, "two Sundays, and the longer wait is kept")

    # Nov 2 2025 the clocks went back: CBP can print the 1 AM hour twice, and March skips the 2 AM hour.
    fall = [row(day="2025-11-02", hour=1, us=(5, 4, 4), average=4, longest=4)] * 2
    days, hours = aw.summarize(fall)
    check(days[("A473", "2025-11-02")]["passengers"] == 10, "a repeated hour adds up in its day")
    check(list(hours) == [("A473", "2025-11", 0, 1)] and hours[("A473", "2025-11", 0, 1)]["days"] == 1,
          "Nov 2 2025 is one Sunday, at the hour CBP prints")

    tmp = Path(tempfile.mkdtemp())
    db = LocalDatabase(tmp / "main.db", tmp / "lca.db", tmp / "search.db")
    db.script(aw.DDL)
    aw.store(db, "JFK", [row(name="Delta", us=(5, 4, 4), average=4, longest=4)], ["2026-12"])
    aw.store(db, "JFK", [row(day="2026-11-03", name="Old Name", us=(5, 4, 4), average=4, longest=4)], ["2026-11"])
    check(query_rows(db, "SELECT terminal, terminal_name FROM airport_wait_days ORDER BY day") == [["A473", "Old Name"], ["A473", "Delta"]],
          "a renamed terminal is one terminal, each day under the name CBP gave it then")
    aw.store(db, "JFK", [], ["2026-12"])
    check(query_rows(db, "SELECT COUNT(*) FROM airport_wait_days")[0][0] == "2", "an empty answer erases nothing")
    two = [row(day=d, us=(5, 4, 4), average=4, longest=4) for d in ("2026-12-26", "2026-12-27")]
    aw.store(db, "JFK", two, ["2026-12"])
    _, short = aw.store(db, "JFK", two[:1], ["2026-12"])
    check(short == ["2026-12"] and query_rows(db, "SELECT COUNT(*) FROM airport_wait_days WHERE day >= '2026-12'")[0][0] == "2",
          "a cut-short answer keeps the days held, and says which month")
    aw.store(db, "JFK", [row(us=(9, 4, 4), average=4, longest=4), two[0]], ["2026-12"])
    check(query_rows(db, "SELECT passengers FROM airport_wait_days WHERE day = '2026-12-27'")[0][0] == "9",
          "a month read again replaces what was held")

    check(query_rows(db, "SELECT weekday, hours FROM airport_wait_day_hours WHERE day = '2026-12-27'")
          == [["0", "[7,0,0,9,36]"]], "a day keeps each hour's sums, under the weekday the site counts")

    check(aw.month_span("2026-12", "2023-05-03", "2026-12-27") == ("2026-12-01", "2026-12-27"), "the last month stops at CBP's day")
    check(aw.month_span("2023-05", "2023-05-03", "2026-12-27") == ("2023-05-03", "2023-05-31"), "the first starts at CBP's")
    print(f"\n{len(FAILS)} failed" if FAILS else "\nall passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

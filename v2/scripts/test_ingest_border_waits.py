"""Tests for ingest_border_waits.py: the hour a reading belongs to, what counts as a wait, and that an hourly
reading is counted once. Run: python3 scripts/test_ingest_border_waits.py"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_border_waits as bw  # noqa: E402
from lib_db import query_rows  # noqa: E402
from lib_local_db import LocalDatabase  # noqa: E402

FAILS: list[str] = []
FEED = json.loads((Path(__file__).resolve().parent / "fixtures" / "border_waits.json").read_text())


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def port(date="12/29/2026", time="01:26:38") -> dict:
    return {"date": date, "time": time}


def main() -> int:
    at = bw.reading_at
    check(at("At 1:00 am PST", port()) == "2026-12-29T01", "this hour belongs to today")
    check(at("At 11:00 pm EST", port(time="04:26:38")) == "2026-12-28T23", "an hour not yet come belongs to yesterday")
    check(at("At Noon CST", port(time="13:00:00")) == "2026-12-29T12", "noon")
    check(at("At Midnight MST", port()) == "2026-12-29T00", "midnight")
    check(at("At 4:17 am EST", port(time="04:26:38")) == "2026-12-29T04", "minutes are dropped")
    check(at("", port()) is None, "no hour, no reading")
    check(bw.weekday_hour("2026-12-29T01") == (2, 1, "2026-12-29"), "Dec 29 2026 is a Tuesday, Sunday being 0")

    def lane(status, minutes="", when="At 1:00 am PST"):
        return bw.lane_reading({"operational_status": status, "delay_minutes": minutes, "update_time": when,
                                "lanes_open": "2"}, port())

    check(lane("N/A") is None, "a lane that doesn't exist")
    for word in ("Update Pending", "Lanes Closed", "something new"):
        check(lane(word)["minutes"] is None, f"{word!r} is no wait, never zero")
    check(lane("no delay", "0")["minutes"] == 0, "no delay with 0 is a wait of zero")
    check(lane("delay", "")["status"] == "pending", "a wait with no figure is unreported")
    check(lane("delay", "9999")["status"] == "pending", "a figure past any wait ever posted is unreported")

    reg = bw.registry()
    lanes, details, unknown = bw.parse(FEED * 20, reg)
    check(unknown == [] and set(details) == {"peace-arch", "san-ysidro", "calexico-west", "calexico-east", "paso-del-norte"},
          f"the fixture's five crossings: {sorted(details)}")
    check(lanes[("calexico-west", "car")]["minutes"] == 30 and lanes[("calexico-west", "car_trusted")]["minutes"] == 5,
          "each lane's own wait")
    check(lanes[("san-ysidro", "car")] == {"status": "pending", "minutes": None, "lanes_open": None,
                                           "read_at": "2026-12-29T01"}, "Update Pending keeps no wait")
    check(("peace-arch", "walk") not in lanes, "no walking lane at Peace Arch")

    with tempfile.TemporaryDirectory() as tmp:
        db = LocalDatabase(*(Path(tmp) / n for n in ("main.db", "lca.db", "search.db")))
        first = bw.write(db, lanes, details, 1)
        again = bw.write(db, lanes, details, 2)
        check(again == (0, 0) and first[1] > 0, f"the same reading counts once: {first} then {again}")
        key = "crossing = 'calexico-west' AND lane = 'car'"
        later = {**lanes, ("calexico-west", "car"): {"status": "open", "minutes": 30, "lanes_open": 2,
                                                     "read_at": "2027-01-05T01"}}
        lanes_changed, counted = bw.write(db, later, details, 3)
        total = query_rows(db, f"SELECT readings, minutes_total FROM border_wait_hours WHERE {key}")
        check(counted == 1 and [[int(a), int(b)] for a, b in total] == [[2, 60]],
              f"the same hour a week later adds to the average: {total}")
        gone = {**later, ("calexico-west", "car"): {"status": "closed", "minutes": None, "lanes_open": None,
                                                    "read_at": "2027-01-05T03"}}
        bw.write(db, gone, details, 4)
        back = bw.write(db, later, details, 5)
        check(back[1] == 0, "a reading seen before the lane closed isn't counted again")
        rows_before = query_rows(db, "SELECT COUNT(*) FROM border_wait_readings")[0][0]
        bw.write(db, {k: v for k, v in later.items() if k != ("calexico-west", "car")}, details, 6)
        kept = query_rows(db, f"SELECT status, minutes FROM border_wait_now WHERE {key}")
        check([list(r) for r in kept] == [["unlisted", None]], f"a lane CBP stops listing keeps its row: {kept}")
        check(query_rows(db, "SELECT COUNT(*) FROM border_wait_readings")[0][0] == rows_before, "and no reading is deleted")
        db.close()

    try:
        bw.parse(FEED, reg)
        check(False, "a short feed is refused")
    except bw.Refusal:
        check(True, "a short feed is refused")
    print(f"{len(FAILS)} failed" if FAILS else "all passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

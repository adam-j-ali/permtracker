#!/usr/bin/env python3
"""How long a 221(g) took, over people who finished and people who hadn't (lib_reported_summary.hold_view)."""
import datetime as dt
import sys

import lib_reported_summary as rs

TODAY = dt.date(2026, 12, 22)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("ok   " if ok else "FAIL ") + what)
    failures += 0 if ok else 1


def person(days: int | None, watched: int | None = None, start: str = "2026-01-05", **more) -> dict:
    """One 221(g): approved after `days`, or still waiting when last heard from `watched` days in."""
    a = dt.date.fromisoformat(start)
    end = (a + dt.timedelta(days=days)).isoformat() if days is not None else None
    seen = (a + dt.timedelta(days=watched if watched is not None else days or 0)).isoformat()
    return {"start": start, "approved": end, "seen": seen, "visa": "h1b", "post": "hyderabad", "reason": "social", **more}


def main() -> int:
    # Ten people: five approved at 10, 20, 30, 40 and 50 days, five still waiting at 100.
    ten = [person(d) for d in (10, 20, 30, 40, 50)] + [person(None, 100) for _ in range(5)]
    v = rs.hold_view(ten, TODAY)
    check(v["people"] == 10 and v["approved"] == 5, f"people and approvals: {v['people']}, {v['approved']}")
    check(v["approvedMedian"] == 30, f"the finished alone: {v['approvedMedian']}")
    by = {p["day"]: p["share"] for p in v["byDay"]}
    check(by.get(30) == 0.3 and by.get(60) == 0.5 and by.get(90) == 0.5, f"the share approved by each day: {by}")
    check(180 not in by, "no share for a day fewer than the floor were watched to")
    check(v["median"] == 50, f"half of everyone, the waiting counted: {v['median']}")

    # Someone last heard from early leaves the count then, and is never read as approved or as still waiting later.
    early = [person(d) for d in (10, 20, 30, 40, 50)] + [person(None, 5) for _ in range(5)]
    e = rs.hold_view(early, TODAY)
    check({p["day"]: p["share"] for p in e["byDay"]}.get(30) is None, "after most have gone quiet, no share")
    # Nobody past half: no median, never a guess.
    slow = rs.hold_view([person(10)] + [person(None, 200) for _ in range(9)], TODAY)
    check(slow["byDay"] == [] and slow["median"] is None and slow["approved"] is None and slow["approvedMedian"] is None,
          "one approval in ten: no median, and the one isn't singled out")

    # The floor holds each group, and a group carries the same figures.
    mixed = ten + [person(12, post="mumbai") for _ in range(4)]
    m = rs.hold_view(mixed, TODAY)
    check([g["id"] for g in m["groups"]["post"]] == ["hyderabad"], f"four at one consulate aren't shown: {m['groups']['post']}")
    check(m["groups"]["visa"][0]["people"] == 14, "a visa's group")
    check(rs.hold_view(ten[:4], TODAY) is None, "under the floor in all, no figure")

    # Only holds that began in the window; a bad span is left out.
    old = [person(9, start="2023-01-05") for _ in range(6)]
    check(rs.hold_view(ten + old, TODAY)["people"] == 10, "older holds describe other years")
    bad = [{**person(5), "approved": "2025-12-01"}]
    check(rs.hold_view(ten + bad, TODAY)["people"] == 10, "an approval before the interview is a misread")

    # The passport's days after the approval, from the floor.
    back = [person(20, passport=(dt.date(2026, 1, 25) + dt.timedelta(days=n)).isoformat()) for n in (3, 4, 5, 6, 7)]
    check(rs.hold_view(back, TODAY)["passport"] == {"people": 5, "median": 5}, "the passport back after the approval")
    check(rs.hold_view(back[:4] + ten, TODAY)["passport"] is None, "four passports are too few")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

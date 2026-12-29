#!/usr/bin/env python3
"""Tests for the groups a person's own step is set beside: lib_step_peers.py, and step_waits' pure parts in
build_wait_trends.py. No database.

    python3 scripts/test_step_peers.py
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_wait_trends as w  # noqa: E402
import lib_reported_summary as rs  # noqa: E402
import lib_step_peers as p  # noqa: E402

failures = 0


def check(cond: bool, msg: str) -> None:
    global failures
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        failures += 1


TODAY = dt.date(2026, 12, 26)


def days_before(n: int) -> str:
    return (TODAY - dt.timedelta(days=n)).isoformat()


def i485(i: int, took: int, ended: int, **more) -> dict:
    """A listed I-485 approved `ended` days ago after `took` days, as reported_cases holds it."""
    return {"id": f"c{i}", "category": "EB-3", "i485_receipt": days_before(ended + took), "i485_decided": days_before(ended),
            "i485_status": "approved", **more}


# The marks are nearest rank: at least that share took that many days or fewer, and no smaller number does.
hundred = p.marks(range(1, 101))
check(hundred == list(p.MARKS), "over 1 to 100 days, each mark is its own share")
odd = sorted((i * 37) % 200 for i in range(237))
for m, d in zip(p.MARKS, p.marks(odd)):
    if not (sum(x <= d for x in odd) * 100 >= m * len(odd) > sum(x < d for x in odd) * 100):
        check(False, f"mark {m} isn't the nearest rank")
check(p.marks([7]) == [7] * len(p.MARKS), "one person is every mark")

# Windows: a finish counts in its own quarter and year and, when it's recent, in right now's two.
check(p.windows_of(dt.date(2026, 11, 3), TODAY) == ["r6", "r24", "2026q4", "2026"], "a finish last month")
check(p.windows_of(dt.date(2026, 3, 31), TODAY) == ["r24", "2026q1", "2026"], "a finish in March, past the 6 months")
check(p.windows_of(dt.date(2022, 12, 31), TODAY) == [], "a finish more than the kept years back counts nowhere")

# Groups: each detail, and the pairs the page asks for, only from what a case says.
full = {"office": "SFV", "category": "EB-2 NIW", "chargeability": "India"}
check(p.groups_of(full, p.FULL) == ["", "office:SFV", "category:niw", "country:india", "office:SFV|category:niw",
                                    "office:SFV|country:india", "category:niw|country:india"], f"every group: {p.groups_of(full, p.FULL)}")
check(p.groups_of({"category": "EB-3"}, p.FULL) == ["", "category:eb3"], "a case with no office or country is in neither's group")
check(p.groups_of({**full, "chargeability": "Nepal"}, ("country",)) == [""], "a country with no line of its own is no closer a match")

# The floor, and what right now stores.
cases = [i485(i, 100 + i, 10, office="SFV" if i < 19 else "NBC") for i in range(39)]
got = p.peers_of([c for c in cases], "i485-gc", TODAY)
check(got[""]["r6"][0] == 39 and "r24" not in got[""], f"everyone together, the 6 months in place of the longer window: {list(got.get('', {}))}")
check("office:NBC" in got and "office:SFV" not in got, "an office with 20 people is a group and one with 19 isn't")
check(sum(got[""]["r6"][2][1:]) == 39 and len(got[""]["2026q4"]) == 2, "right now carries its bars, a past quarter doesn't")
text = json.dumps(got)
check(not any(c["id"] in text for c in cases), "no case's own row is in what's stored")

# A step that hasn't finished, or that finishes after today, counts nowhere.
check(p.peers_of([{**c, "i485_decided": None} for c in cases], "i485-gc", TODAY) == {}, "a pending case is in no group")
check(p.peers_of([i485(i, 100, -5) for i in range(30)], "i485-gc", TODAY) == {}, "a day still to come is in no group")

# One consulate holding most of the cases can't stand for every consulate.
def visa(i: int, post: str) -> dict:
    return {"id": f"v{i}", "post": post, "nvc_complete": days_before(100), "consular_interview": days_before(20)}
most = p.peers_of([visa(i, "manila" if i < 40 else "london") for i in range(60)], "nvc-interview", TODAY)
check("post:manila" in most and "" not in most, f"40 of 60 at one consulate: {list(most)}")
even = p.peers_of([visa(i, f"post{i % 4}") for i in range(60)], "nvc-interview", TODAY)
check("" in even, "spread over four consulates, everyone's group is kept")
# Posts often name no consulate: with none named, everyone's days still count together.
unnamed = p.peers_of([visa(i, "") for i in range(60)], "nvc-interview", TODAY)
check(list(unnamed) == [""], f"nobody names a consulate: {list(unnamed)}")

# Family and employment are never one group.
family = [{**i485(i, 200, 10), "category": "Family"} for i in range(25)]
both = p.step_peers([*cases, *family], TODAY)
check(both["peers:employment"]["steps"]["i485-gc"][""]["r6"][0] == 39, "a family case isn't in the employment groups")
check(set(both) == {"peers:employment", "peers:family"} and both["peers:family"]["today"] == TODAY.isoformat(), "the two summaries, dated")
check(all(s["id"] in p.BY_ID or s["id"].startswith("i140-") for s in p.STEPS.values()), "each step is one the reports already count")
check(rs.RECENT_DAYS == 183 and rs.WIDE_DAYS == 365, "the page's words for the two windows are 6 and 12 months")

# ---------------------------------------------------------------------------
# DOL's two waits, by the month filed and by the month decided
# ---------------------------------------------------------------------------
check(w.month_end("2026-02") == "2026-02-28" and w.month_end("2025-12") == "2025-12-31", "a month's last day, over the year's end too")
quick = [100] * 200
filed = {"2026-01": quick, "2026-10": quick, "2026-02": quick, "2014-09": quick, "2026-03": quick[:50]}
kept = w.filed_months(filed, "2026-12-24", {"2026-01": (5, 1000), "2026-02": (300, 1000)})
check(list(kept) == ["2026-01"], f"only a finished month: not one still short of its days, a third waiting, before the files or under the floor ({list(kept)})")
months, now = w.decided_months({"2026-11": quick, "2026-12": [90] * 150, "2026-08": quick[:20]}, "2026-12-24")
check(list(months) == ["2026-11", "2026-12"] and now is not None and now["m"] == "2026-11", "the newest whole month is right now's, never the one under way")
check(now is not None and sum(now["bars"][1:]) == 200, "with everyone in its bars")
f, d = w.defaultdict(list), w.defaultdict(list)
w.spread([("2026-01", "2026-05", "120", "3"), ("2026-01", None, 90, 2), ("2026-01", "2026-05", -4, 1), ("2026-01", "2026-05", None, 1)], f, d)
check(sorted(f["2026-01"]) == [90, 90, 120, 120, 120] and d["2026-05"] == [120] * 3, "counted rows spread to days; one before its filing or undated left out")
census = {"matrix": [{"month": "2026-01", "status": "ANALYST REVIEW", "is_final": 0, "n": "40"}, {"month": "2026-01", "status": "CERTIFIED", "is_final": 1, "n": 60}]}
check(w.waiting_by_month(census) == {"2026-01": (40, 100)} and w.waiting_by_month({}) == {}, "the still waiting and the received, by month")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)

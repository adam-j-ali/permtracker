#!/usr/bin/env python3
"""When a figure over shared asylum timelines may show. Loosening any of the four numbers, or working a figure out any
other way than the Privacy Policy's "Timelines You Share" says, fails here."""
from __future__ import annotations

import datetime as dt
import json
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import lib_reported_summary as rs  # noqa: E402

DAY = dt.date(2027, 1, 4)
WEEK = dt.timedelta(days=7)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def row(person: int, office: str | None = "newark", outcome: str | None = None, **waits: int) -> dict:
    return {"person": person, **({"office": office} if office else {}), **({"outcome": outcome} if outcome else {}), **waits}


def people(n: int, start: int = 1, **more) -> list[dict]:
    return [row(i, filedToInterview=700 + 7 * i, **more) for i in range(start, start + n)]


def decided(granted: int, referred: int, denied: int) -> list[dict]:
    each = ["granted"] * granted + ["referred"] * referred + ["denied"] * denied
    return [row(i, office=None, outcome=o, filedToDecision=800 + i) for i, o in enumerate(each)]


print("the four numbers, as approved")
check({k: v for k, v in rs.ASYLUM_RULES.items() if k != "_"} ==
      {"minPeople": 5, "minDecisions": 20, "minDecisionsMoved": 5, "rebuildDays": 7}, "5 people, 20 decisions, 5 decisions up or down, 7 days")

print("the waits")
four, five = rs.asylum_view(people(4), DAY, None), rs.asylum_view(people(5), DAY, None)
check(four["all"] == [] and four["offices"] == [], "4 people show nothing, together or by office")
check(five["all"] == [{"id": "filedToInterview", "weeks": 103, "people": 5}], "5 people show a median in whole weeks and their count")
check(five["offices"] == [{"id": "newark", "waits": [{"id": "filedToInterview", "weeks": 103}]}], "an office shows its median alone, with no count")
three_each = [row(p, filedToInterview=700 + 10 * p + k) for p in (1, 2) for k in range(3)]
check(rs.asylum_view(three_each, DAY, None)["all"] == [], "6 timelines from 2 connections are 2 people")
check(rs.asylum_view(people(4) + people(1, 9, office="miami"), DAY, None)["offices"] == [], "no office shows on another's people")
check(len(rs.asylum_view(people(4) + people(1, 9, office="miami"), DAY, None)["all"]) == 1, "while everyone together does")

print("once a week")
check(rs.asylum_view(people(9), DAY + WEEK - dt.timedelta(days=1), five) == five, "six days on, nothing moves whatever came in")
check(rs.asylum_view([], DAY + dt.timedelta(days=1), five) == five, "nor when a timeline is taken away")
later = rs.asylum_view(people(9), DAY + WEEK, five)
check(later["builtOn"] == (DAY + WEEK).isoformat() and later["all"][0]["people"] == 9, "on the seventh day it's worked out again")
nine = rs.asylum_view(people(9), DAY, None)
gone = rs.asylum_view(people(8), DAY + WEEK, nine)
check(gone == {**rs.asylum_view(people(8), DAY + WEEK, None), "lastDecisions": 0} and gone["all"] != nine["all"], "a removed timeline is in no wait's median or count by then")
check(rs.asylum_view(people(4), DAY + WEEK, five)["all"] == [], "and goes when it's under the floor")

print("how cases ended")
check(rs.asylum_view(decided(10, 5, 4), DAY, None)["outcomes"] is None, "19 decisions show nothing")
first = rs.asylum_view(decided(10, 6, 4), DAY, None)
check(first["outcomes"] == {"asOf": DAY.isoformat(), "granted": 10, "referred": 6, "denied": 4}, "20 show as counts")
check(not any("outcome" in json.dumps(o) for o in first["offices"]), "never by office")
second = rs.asylum_view(decided(14, 6, 4), DAY + WEEK, first)
check(second["outcomes"] == first["outcomes"] and second["builtOn"] != first["builtOn"], "4 more a week later leave the published counts as they were")
third = rs.asylum_view(decided(14, 7, 4), DAY + 2 * WEEK, second)
check(third["outcomes"]["granted"] == 14 and third["outcomes"]["referred"] == 7, "5 more, counted from the version published, make a new one")
many = rs.asylum_view(decided(20, 6, 4), DAY, None)
check(rs.asylum_view(decided(16, 6, 4), DAY + WEEK, many)["outcomes"] == many["outcomes"], "4 removed leave the published counts as they were")
check(rs.asylum_view(decided(15, 6, 4), DAY + WEEK, many)["outcomes"]["granted"] == 15, "5 removed make a new version without them")
under = rs.asylum_view(decided(9, 6, 4), DAY + WEEK, first)
check(under["outcomes"] is None, "removals under 20 take the counts away")
back = rs.asylum_view(decided(11, 6, 4), DAY + 2 * WEEK, under)
check(back["outcomes"] is None, "and one more report doesn't bring them back beside the old version")
check(rs.asylum_view(decided(15, 6, 4), DAY + 2 * WEEK, under)["outcomes"] is not None, "5 more than the last version does")
twice = decided(10, 6, 3) + [decided(10, 6, 3)[0]]
check(rs.asylum_view(twice, DAY, None)["outcomes"] is None, "the same case shared twice from one connection is one decision")

print("apart from every other case")
doc = {"ok": True, "timelines": [], "consular": [], "asylum": people(5)}
check(b.export_lists(doc)["asylum"] == people(5) and "asylum" not in b.export_lists({k: v for k, v in doc.items() if k != "asylum"}), "the export's list is read when it's sent")


class Db:
    """A local database with the two calls the summary writer makes."""
    def __init__(self) -> None:
        self.c = sqlite3.connect(":memory:")

    def execute(self, sql, args=None):
        return self.pipeline([{"sql": sql, "args": args or []}])[0]

    def pipeline(self, reqs):
        return [self.c.execute(r["sql"], r["args"]).fetchall() for r in reqs]


import lib_db  # noqa: E402

lib_db.query_rows = lambda db, sql, args=None: [list(r) for r in db.execute(sql, args)]
lib_db.stmt = lambda sql, args=None: {"sql": sql, "args": args or []}
db = Db()
check(b.stored_summary(db, b.ASYLUM_TOTALS) is None, "no table yet reads as no version")
b.write_summaries(db, {"all": "{}", b.ASYLUM_TOTALS: json.dumps(first)})
check(b.stored_summary(db, b.ASYLUM_TOTALS) == first, "the version published is read back")
b.write_summaries(db, {"all": "{}"}, keep=(b.ASYLUM_TOTALS,))
check(b.stored_summary(db, b.ASYLUM_TOTALS) == first, "a build that didn't read Convex keeps it")
b.write_summaries(db, {"all": "{}"})
check(b.stored_summary(db, b.ASYLUM_TOTALS) is None, "one that did, and was sent no asylum list, drops it")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)

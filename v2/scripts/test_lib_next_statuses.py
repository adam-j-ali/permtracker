#!/usr/bin/env python3
"""What usually comes next after each USCIS status, and how long (lib_next_statuses.py).

    python3 scripts/test_lib_next_statuses.py

The counting (one departure a status a case, a status that comes back, a run of one title, titles off the site's
list), the day math (timed only from a start we watched, Eastern days between the two starts), the recent window and
the floors.
"""
from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_next_statuses import (  # noqa: E402
    MIN_MOVES, NEXT_KEEP, OTHER, WINDOW_DAYS, NextStatuses, first_half_day, moves, summary_lines, title_of,
)
from lib_reported_summary import REPORT_FLOOR  # noqa: E402
from lib_step_times import Visit, history_from_rows  # noqa: E402

fails: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


RECEIVED = "Case Was Received and A Receipt Notice Was Sent"
FEE = "Fingerprint Fee Was Received"
PROCESSING = "USCIS Is currently Processing the Case"
INTERVIEW = "Interview Was Scheduled"
APPROVED = "Case Was Approved"
CARD = "Card Was Mailed To Me"
UNLISTED = "A Status Nobody Has Seen"


def v(status, first, last, on=None, grp="waiting"):
    return Visit(status=status, grp=grp, first_seen=first, last_seen=last, usc_on=on, office=None)


# ---- titles, from the site's one list ----
check(title_of("case was received  and a receipt notice was sent") == RECEIVED, "a title matches whatever its casing and spacing")
check(title_of(UNLISTED) is None, "words off the list aren't a title")

# ---- a move, and its days ----
road = [
    v(RECEIVED, "2026-11-25", "2026-11-27", on="2026-11-24"),   # USCIS's own day, a day before our first look: watched
    v(FEE, "2026-11-29", "2026-12-03"),                          # no day given: the middle of our two looks, Nov 28
    v(PROCESSING, "2026-12-05", "2026-12-09", on="2026-12-04"),  # USCIS's day between our looks
]
got = moves(road)
check([(m.left, m.to) for m in got] == [(RECEIVED, FEE), (FEE, PROCESSING)], "each status followed by a different one is a move")
check(got[0].days == 4, "received Nov 24 to the fee Nov 28 is 4 days")
check(got[1].days == 6, "the fee Nov 28 to processing Dec 4 is 6 days")
check(got[0].on == "2026-11-28" and got[1].on == "2026-12-04", "a move's day is the next status's start")

# A first status read with no day of USCIS's: counted, never timed.
got = moves([v(RECEIVED, "2026-11-25", "2026-11-27"), v(FEE, "2026-11-29", "2026-12-01")])
check(len(got) == 1 and got[0].days is None, "a status we didn't watch begin counts in the shares but isn't timed")

# A first status USCIS dates three weeks before our first look: chosen for having waited, so not timed.
got = moves([v(RECEIVED, "2026-11-25", "2026-11-27", on="2026-11-04"), v(FEE, "2026-11-29", "2026-12-01")])
check(len(got) == 1 and got[0].days is None, "a status first seen past the week's slack isn't timed")

# A status that comes back counts its first departure only; a run of one title is one status.
got = moves([
    v(RECEIVED, "2026-11-25", "2026-11-27", on="2026-11-25"),
    v("USCIS IS CURRENTLY PROCESSING THE CASE", "2026-11-29", "2026-11-30"),
    v(PROCESSING, "2026-12-01", "2026-12-02"),
    v(INTERVIEW, "2026-12-03", "2026-12-04"),
    v(PROCESSING, "2026-12-05", "2026-12-06"),
    v(APPROVED, "2026-12-07", "2026-12-08", grp="approved"),
])
check([(m.left, m.to) for m in got] == [(RECEIVED, PROCESSING), (PROCESSING, INTERVIEW), (INTERVIEW, PROCESSING)],
      "processing's second departure isn't counted, and its two spellings are one status")
check(got[1].days == 4, "a run of one title is timed from its first row's start: Nov 28 to Dec 2, the interview "
      "dated by our looks on Dec 2 and 3")

# Words off the list: a move into them is another status; a move out of them isn't counted.
got = moves([v(RECEIVED, "2026-11-25", "2026-11-27"), v(UNLISTED, "2026-11-29", "2026-11-30"), v(FEE, "2026-12-01", "2026-12-02")])
check([(m.left, m.to) for m in got] == [(RECEIVED, OTHER)], "into unlisted words is another status, out of them uncounted")

check(moves([v(RECEIVED, "2026-11-25", "2026-12-01")]) == [], "one status is no move")

# ---- the median: the first day by which half had come ----
check(first_half_day(Counter({1: 1, 2: 1, 3: 1, 10: 1})) == 2, "half of four came by day 2")
check(first_half_day(Counter({4: 3, 9: 2})) == 4, "half of five came by day 4")
check(first_half_day(Counter({4: REPORT_FLOOR - 1})) is None, "no median under the floor")
check(first_half_day(Counter({4: 4}), moves=9) is None, "no median when the timed moves are under half of the moves")
check(first_half_day(Counter({4: 5}), moves=9) == 4, "a median when at least half are timed")


# ---- the figures: window, floors, every form together ----
def history(form, a, b, first, on_a, gap):
    """A case watched entering `a` on `on_a` and seen at `b` `gap` days later."""
    import datetime as dt
    start = dt.date.fromisoformat(on_a)
    seen_b = (start + dt.timedelta(days=gap)).isoformat()
    return {"form": form, "office": None, "visits": [
        v(a, first, first, on=on_a),
        v(b, seen_b, seen_b, on=seen_b),
    ]}


ns = NextStatuses()
hs = []
for i in range(40):
    hs.append(history("I-485", RECEIVED, FEE, "2026-11-25", "2026-11-25", 3 + i % 5))     # days 3..7
for i in range(10):
    hs.append(history("I-485", RECEIVED, PROCESSING, "2026-11-25", "2026-11-25", 10))
hs.append(history("I-485", RECEIVED, INTERVIEW, "2026-11-25", "2026-11-25", 12))           # under the floor: pooled
hs.append(history("I-485", RECEIVED, UNLISTED, "2026-11-25", "2026-11-25", 12))            # off the list: pooled
for i in range(MIN_MOVES - 1):
    hs.append(history("I-765", RECEIVED, FEE, "2026-11-25", "2026-11-25", 2))              # one short of its own entry
hs.append(history("I-485", PROCESSING, APPROVED, "2026-06-01", "2026-06-01", 5))           # long before the window
hs.append({"form": "", "office": None, "visits": [v(RECEIVED, "2026-11-25", "2026-11-25"), v(FEE, "2026-11-27", "2026-11-27")]})
passed = list(ns.watch(iter(hs)))
check(passed == hs, "watch hands every history on unchanged")
doc = ns.figures(lambda: "2026-12-12")
by = {(e["form"], e["status"]): e for e in doc["entries"]}
e = by.get(("I-485", RECEIVED))
check(e is not None and e["moves"] == 52, "the I-485s that left received: 40 + 10 + 2")
nxt = {n["status"]: n for n in (e or {}).get("next", [])}
check(nxt.get(FEE, {}).get("n") == 40 and nxt.get(FEE, {}).get("median") == 5, "the fee: 40 cases, half by day 5")
check(nxt.get(PROCESSING, {}).get("median") == 10, "processing: half by day 10")
check(INTERVIEW not in nxt and nxt.get(OTHER, {}).get("n") == 2, "a next status under the floor and words off the list are pooled")
check(nxt.get(OTHER, {}).get("median") is None, "the pooled statuses carry no median")
check([n["status"] for n in e["next"]][-1] == OTHER if e else False, "the pooled statuses come last")
check(("I-765", RECEIVED) not in by, f"a form under {MIN_MOVES} moves has no entry of its own")
pooled = by.get((None, RECEIVED))
check(pooled is not None and pooled["moves"] == 52 + MIN_MOVES - 1, "every form together counts the small form's moves")
check(("I-485", PROCESSING) not in by, f"a move older than {WINDOW_DAYS} days doesn't count")
check(doc["from"] == "2026-11-27" and doc["as_of"] == "2026-12-12" and doc["days"] == 15, "the window's first move day and its span")
check(not any(e["form"] == "" for e in doc["entries"]), "a history with no form isn't counted")

# NEXT_KEEP named statuses at most.
ns = NextStatuses()
titles = [FEE, PROCESSING, INTERVIEW, APPROVED, CARD, "Case Was Denied", "Interview Was Completed And My Case Must Be Reviewed"]
for k, t in enumerate(titles):
    for _ in range(10 - k):
        ns.add(history("I-130", RECEIVED, t, "2026-11-25", "2026-11-25", 4))
e = next(x for x in ns.figures("2026-12-12")["entries"] if x["form"] == "I-130")
named = [n for n in e["next"] if n["status"] != OTHER]
check(len(named) == NEXT_KEEP and [n["status"] for n in named] == titles[:NEXT_KEEP], f"the {NEXT_KEEP} commonest are named, commonest first")
check(e["next"][-1]["status"] == OTHER and e["next"][-1]["n"] == (10 - 5) + (10 - 6), "the rest are counted together")

# ---- from the table's rows, nothing carries a receipt number ----
rows = []
for i in range(MIN_MOVES):
    r = f"IOE09{i:08d}"
    rows += [(r, "I-485", RECEIVED, "waiting", "2026-11-25", "2026-11-25", "2026-11-27", ""),
             (r, "I-485", FEE, "waiting", "", "2026-11-29", "2026-12-01", "")]
ns = NextStatuses()
for h in history_from_rows(rows):
    ns.add(h)
doc = ns.figures("2026-12-12")
check(len(doc["entries"]) == 2, "one form's entry and every form's")
check(not re.search(r"[A-Z]{3}[0-9]{10}", json.dumps(doc)), "the doc holds no receipt number")
check(any("I-485" in line for line in summary_lines(doc)), "the dry run's lines name each form")

if fails:
    print(f"\n{len(fails)} failed")
    sys.exit(1)
print("\nall passed")

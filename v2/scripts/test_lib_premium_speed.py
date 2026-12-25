"""lib_premium_speed: the received day a case takes, which approvals count, the weeks, and that no receipt is kept."""
import datetime as dt
import json
import sys

import lib_premium_speed as m
from lib_premium_speed import PremiumSpeed, quartile
from lib_weekly_waits import WeeklyWaits

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


def number(n: int) -> str:
    return f"IOE{n:010d}"


m.MIN_WEEK = 1
SETTLED = dt.date(2026, 12, 16)  # a Wednesday: the last whole week ends Sunday, December 13
START = 90_000


def speed(*cases, settled=SETTLED, near="2026-11-16"):
    """The figures for `cases` (number, form, received, approved) among 41 receipts received on `near`."""
    s = PremiumSpeed(settled)
    around = [(START + i * 10, "I-765", near, "") for i in range(-20, 21)]
    for n, form, received, approved in sorted([*around, *cases]):
        s.add(number(n), form, received, approved)
    return s.figures("2026-12-16")


def days(doc) -> dict:
    return {monday: {d: n for d, n in enumerate(counts) if n} for monday, counts in doc["weeks"]}


# The clock: business days, Thanksgiving left out. November 16 to December 7 is 14.
got = speed((START + 1, "I-140", "", "2026-12-07"))
check(days(got) == {"2026-12-07": {14: 1}}, f"dated by its neighbours, 14 business days over Thanksgiving: {days(got)}")
check(got["dated"] == [0, 1], "and counted as dated by its neighbours")
got = speed((START + 1, "I-140", "2026-11-18", "2026-12-07"))
check(days(got) == {"2026-12-07": {12: 1}} and got["dated"] == [1, 0], f"USCIS's own day comes first: {days(got)}")
check(got["rule"] == [1, 0, 0], f"and the neighbours' day, two off, is counted against it: {got['rule']}")
check(speed((START + 1, "I-140", "2026-11-17", "2026-12-07"))["rule"] == [1, 0, 1], "one business day off is one off")
check(speed((START + 1, "I-140", "2026-11-16", "2026-12-07"))["rule"] == [1, 1, 0], "the same day is the same")

# What counts.
check(days(speed((START + 1, "I-140", "", "2026-12-09"))) == {"2026-12-07": {16: 1}}, "16 business days is still premium")
check(speed((START + 1, "I-140", "", "2026-12-10"))["weeks"] == [], "17 isn't")
check(speed((START + 1, "I-129", "", "2026-12-07"))["weeks"] == [], "another form isn't")
check(speed((START + 1, "I-140", "", "2026-12-14"), near="2026-12-07")["weeks"] == [], "an approval after the last whole week isn't")
check(speed((START + 1, "I-140", "", "2026-11-13"))["weeks"] == [], "nor one its neighbours date after its approval")
check(speed((START + 1, "I-140", "", "2026-12-07"), settled=None)["weeks"] == [], "with no finished day, nothing is counted")

# The neighbours: near enough, and enough of them.
far = speed((START + 200 + m.REACH + 1, "I-140", "", "2026-12-07"))
check(far["weeks"] == [] and far["undated"] == 1, "no known number within reach: no day, and said so")
edge = speed((START + 200 + m.REACH - 35, "I-140", "", "2026-12-07"))
check(edge["undated"] == 1, "four within reach are too few")
edge = speed((START + 200 + m.REACH - 40, "I-140", "", "2026-12-07"))
check(edge["undated"] == 0, "five are enough")
s = PremiumSpeed(SETTLED)
for i in range(6):
    s.add(number(START + i), "I-140", "2026-11-16" if i != 3 else "2026-12-01", "")
check(s.near_day(START + 3) == "2026-11-16", "a number never dates itself")
s = PremiumSpeed(SETTLED)
s.add("LIN3590000001", "I-140", "2026-11-16", "2026-12-07")
check(s.figures("2026-12-16")["weeks"] == [], "a paper receipt's number carries no day of its own")

# Weeks: the newest thirteen, oldest first, and one with too few is left out.
m.MIN_WEEK = 2
got = speed((START + 1, "I-140", "", "2026-12-01"), (START + 2, "I-140", "", "2026-12-07"), (START + 3, "I-140", "", "2026-12-09"))
check(days(got) == {"2026-12-07": {14: 1, 16: 1}} and got["dated"] == [0, 2], f"a week with one approval is left out: {days(got)}")
m.MIN_WEEK = 1
s = PremiumSpeed(SETTLED)
check((s.monday, s.sunday) == (dt.date(2026, 9, 14), dt.date(2026, 12, 13)), f"thirteen whole weeks: {s.monday} to {s.sunday}")
check(PremiumSpeed(dt.date(2026, 12, 13)).sunday == dt.date(2026, 12, 13), "a finished Sunday ends its own week")

check([quartile([0, 1, 0, 2, 1], q) for q in (0.25, 0.5, 0.75)] == [1, 3, 3], "the quartiles, by the day they're reached")
check("IOE" not in json.dumps(got), "no receipt number is kept")

# In the load's one read: WeeklyWaits hands each receipt over once, with the days it already works out.
rows = []
for i in range(-20, 21):
    rows.append((number(START + i * 10), "I-765", "Case Was Received", "waiting", "2026-11-16", "2026-11-20", "2026-12-15", ""))
rows.append((number(START + 1), "I-140", "Case Was Approved", "approved", "2026-12-07", "2026-12-08", "2026-12-15", ""))
# A card in the post says nothing about the day it was approved.
rows.append((number(START + 2), "I-140", "Card Was Mailed To Me", "approved", "2026-12-07", "2026-12-08", "2026-12-15", ""))
s = PremiumSpeed(SETTLED)
passed = list(WeeklyWaits(also=s.add).watch(iter(sorted(rows))))
check(len(passed) == len(rows), "every row passes through")
check(days(s.figures("2026-12-16")) == {"2026-12-07": {14: 1}}, f"the approval counts and the card doesn't: {days(s.figures('2026-12-16'))}")

print("all passed" if not fails else f"{fails} failed")
sys.exit(1 if fails else 0)

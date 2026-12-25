"""lib_month_lines: how many of a filing month's cases were still open at the end of each finished week."""
import datetime as dt
import json
import re

import lib_month_lines as m
from ingest_uscis_sample import decided_day

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


SETTLED = dt.date(2026, 12, 21)  # a Monday: the week to Sunday the 20th is the last whole one
check(m.week_ends(SETTLED) == ["2026-12-06", "2026-12-13", "2026-12-20"], "whole weeks only, from the first watched")
check(m.week_ends(dt.date(2026, 12, 20))[-1] == "2026-12-20", "a Sunday that's settled counts")
check(m.week_ends(dt.date(2026, 12, 5)) == [] and m.week_ends(None) == [], "no finished week, no weeks")
check(len(m.week_ends(dt.date(2028, 12, 31))) == m.WEEKS and m.week_ends(dt.date(2028, 12, 31))[-1] == "2028-12-31", "a year of weeks at most")
check(m.month_end("2026-12") == "2026-12-31" and m.month_end("2028-02") == "2028-02-29", "a month's last day")

HEAD = "receipt,form,grp,status,checked_on,since_on,month,kind\n"
cases: list[str] = []
history: list[tuple] = []
n = 0


def case(times: int, month: str, *runs: tuple[str, str, str], form: str = "I-485", once: bool = False) -> None:
    """`runs` are (group, the notice's day, first seen); `once` leaves the case out of the history."""
    global n
    for _ in range(times):
        n += 1
        receipt = f"IOE{n:010d}"
        cases.append(f'{receipt},{form},{runs[-1][0]},"A status, with a comma",{runs[-1][2] if once else "2026-12-22"},{runs[-1][2]},{month},cycle\n')
        if not once:
            history.extend((receipt, form, "A status", g, noted, seen, "2026-12-22", "") for g, noted, seen in runs)


def figures(shown: dict, settled: dt.date | None = SETTLED) -> dict | None:
    lines = m.MonthLines([HEAD, *cases], settled, decided_day)
    passed = list(lines.watch(iter(history)))
    check(passed == history, "every history row passes through")
    return lines.figures(shown)


def standing(share: float, month: str, form: str = "I-485") -> dict:
    return {month: {form: {"groups": {"waiting": {"share": share - 0.01}, "rfe": {"share": 0.01}, "approved": {"share": 1 - share}}}}}


W = ("waiting", "", "2026-11-28")
case(100, "2026-03", W)
case(10, "2026-03", W, ("approved", "2026-12-08", "2026-12-09"))         # leaves in the second week
case(5, "2026-03", W, ("denied", "2026-12-12", "2026-12-15"))            # seen in the third week, dated in the second
case(5, "2026-03", W, ("approved", "", "2026-12-15"))                    # no day on the notice: the day it was seen
case(5, "2026-03", W, ("approved", "2026-05-01", "2026-12-15"))          # a notice day too old to be this decision's
case(20, "2026-03", ("approved", "2026-06-01", "2026-11-27"))            # decided long before
case(4, "2026-03", ("approved", "2026-12-10", "2026-12-14"))             # first seen decided, dated: open until then
case(3, "2026-03", ("approved", "", "2026-12-14"))                       # first seen decided, no day: can't be placed
case(6, "2026-03", ("approved", "", "2026-11-30"), once=True)            # looked at once, decided
case(7, "2026-03", ("waiting", "", "2026-12-16"), once=True)             # looked at once, open: open before too
case(2, "2026-03", W, ("approved", "2026-12-02", "2026-12-02"), ("waiting", "", "2026-12-16"))  # reopened
case(1, "2026-03", W, ("approved", "2026-12-21", "2026-12-22"))          # after the last week's end
got = figures(standing(109 / 168, "2026-03"))
total = 168 - 3
check(got == {"weeks": ["2026-12-06", "2026-12-13", "2026-12-20"], "forms": {"I-485": [["2026-03", total, [
    100 + 10 + 5 + 5 + 5 + 4 + 7 + 1, 100 + 5 + 5 + 7 + 1, 100 + 7 + 2 + 1]]]}}, "each case open at each week's end")
check(not re.search(r"[A-Z]{3}\d{6}", json.dumps(got)), "no receipt number in the document")
check(figures(standing(109 / 168 + 0.03, "2026-03"))["forms"] == {}, "a month standing apart from the pages' figure is left out")
check(figures({})["forms"] == {}, "so is one the pages show no figure for")
check(figures(standing(0.5, "2026-03"), None) is None, "no finished day, no document")

cases.clear(), history.clear()
case(99, "2026-04", W)
case(100, "2026-05", W)
case(100, "2026-11", W)
case(100, "2026-12", W)
case(100, "2023-11", W)
case(100, "2026-05", W, form="")
every = {k: v for month in ("2026-04", "2026-05", "2026-11", "2026-12", "2023-11") for k, v in standing(1.0, month).items()}
got = figures(every)
check([r[0] for r in got["forms"]["I-485"]] == ["2026-05", "2026-11"] and list(got["forms"]) == ["I-485"],
      "too few cases, a month still running, one past three years and a case with no form are left out")

m.WEEKS_FROM = "2026-11-22"
got = figures(every)
check(got["forms"]["I-485"][1][2] == [None, None, 100, 100, 100], "no figure for a month before it ended")

print(f"{fails} failed")
raise SystemExit(1 if fails else 0)

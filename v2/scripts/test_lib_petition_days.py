"""lib_petition_days: which day a decision takes, which cases count, and that no receipt number is kept."""
import json

import lib_petition_days
from lib_petition_days import PetitionDays

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


OK, NO, WAIT = "approved", "denied", "waiting"


def case(n: int, *steps, form="I-140", prefix="IOE00001"):
    """One receipt's history rows: (status, group, USCIS's day) in the order the sample saw them."""
    return [(f"{prefix}{n:05d}", form if i == 0 else "", s, g, on, f"2026-12-{i + 1:02d}", f"2026-12-{i + 1:02d}", "")
            for i, (s, g, on) in enumerate(steps)]


def figures(*cases):
    d = PetitionDays()
    seen = sum(1 for _ in d.watch(r for c in cases for r in c))
    return d.figures(), seen


lib_petition_days.MIN_CASES = 1
APPROVED = ("Case Approved", OK, "2026-07-20")
got, seen = figures(
    case(1, APPROVED),
    # A later status that carries another day never moves the approval's own.
    case(2, APPROVED, ("Approval Case Decision Rendered", OK, "2026-11-26")),
    # An approval USCIS's words give no day for is counted, without one.
    case(3, ("Approval Case Decision Rendered", OK, "2026-11-26")),
    # Decided twice: the newest decision's day.
    case(4, ("Case Was Denied", NO, "2026-07-21"), ("Case Was Reopened", WAIT, "2026-08-01"), ("Case Was Denied", NO, "2026-09-02")),
    # Denied, then approved after a motion: an approval, on its own day.
    case(5, ("Case Was Denied", NO, "2026-07-21"), ("Case Was Approved", OK, "2026-10-05")),
    # Approved, then reopened: open again, and on no day.
    case(6, APPROVED, ("Case Was Reopened", WAIT, "2026-11-01")),
    case(7, ("Request for Additional Evidence Was Sent", "rfe", "2026-08-01")),
    case(8, APPROVED, form="I-485"),
    case(9, APPROVED, prefix="SRC35304"),
)
b = got.get("IOE00001", {})
check(seen == 14, f"every row passes through ({seen})")
check(list(got) == ["IOE00001"], f"online blocks only ({list(got)})")
check(b.get("cases") == 7 and b.get("open") == 2 and b.get("undated") == 1, f"cases, open and undated ({b})")
check(b.get("days") == [["2026-07-20", 2, 0], ["2026-09-02", 0, 1], ["2026-10-05", 1, 0]], f"each decision on its own day ({b.get('days')})")
check("0000100001" not in json.dumps(got), "no receipt number is kept")
lib_petition_days.MIN_CASES = 8
check(figures(case(1, APPROVED))[0] == {}, "a block with too few I-140s is left out")

raise SystemExit(1 if fails else 0)

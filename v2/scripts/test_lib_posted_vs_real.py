"""USCIS's posted time against the sample: the dates, and which months may say what.

Run: python3 scripts/test_lib_posted_vs_real.py
"""
from __future__ import annotations

import datetime as dt
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_posted_vs_real as p

FAILED: list[str] = []


def check(name: str, got: object, want: object) -> None:
    if got != want:
        FAILED.append(f"{name}: got {got!r}, wanted {want!r}")


def posting(published: str, months: float, office: str = "A", sub: str = "S", form: str = "I-90") -> dict:
    return {"form": form, "subtype": sub, "office": office, "published": published, "posted": months}


def figures(decided: int, n: int = 100, form: str = "I-90", whole: int = 1) -> dict:
    return {"_whole": whole, form: {"counted": n, "drawn_cases": 0 if whole else n,
                                    "groups": {"waiting": {"share": (n - decided) / n}}}}


day = dt.date
# A posting stands from its day; a later one, or a stale one, doesn't.
ROWS = [posting("2025-01-10", 8), posting("2025-02-10", 9), posting("2024-09-01", 30, "B")]
check("newest by the day", p.posted_on(ROWS, "I-90", day(2025, 1, 15)), (8, 8))
check("on its own day", p.posted_on(ROWS, "I-90", day(2025, 2, 10)), (9, 9))
check("stale row dropped", p.posted_on(ROWS, "I-90", day(2024, 11, 14)), (30, 30))
check("nothing recent", p.posted_on(ROWS, "I-90", day(2025, 6, 1)), None)
check("two offices", p.posted_on([posting("2025-01-10", 8), posting("2025-01-10", 12, "B")], "I-90", day(2025, 1, 15)), (8, 12))

# January 2025 at 6 months: its last case runs out Aug 1 2025 (Jan 31 + 183 days).
JAN = figures(70)
check("not run out for the month's last case", p.month_row("I-90", "2025-01", JAN, day(2025, 8, 1), (6, 6)), None)
row = p.month_row("I-90", "2025-01", JAN, day(2025, 8, 2), (6, 6))
check("run out, measured, short", (row["basis"], row["verdict"]), ("measured", "short"))
# The 15th + 183 days is Jul 17 2025: 45 days after is Aug 31.
check("45 days on is still measured", p.month_row("I-90", "2025-01", JAN, day(2025, 8, 31), (6, 6))["basis"], "measured")
check("46 days on is a ceiling", p.month_row("I-90", "2025-01", JAN, day(2025, 9, 1), (6, 6))["basis"], "ceiling")
old = p.month_row("I-90", "2025-01", figures(95), day(2026, 1, 1), (6, 6))
check("a ceiling above 80 can't be told", (old["verdict"], old["why"]), ("cannot tell", "aged"))
check("measured and held", p.month_row("I-90", "2025-01", figures(95), day(2025, 8, 2), (6, 6))["verdict"], "held")
paid = p.month_row("I-140", "2025-01", figures(95, form="I-140"), day(2025, 8, 2), (6, 6))
check("premium form never held", (paid["verdict"], paid["why"]), ("cannot tell", "premium"))
check("a sample's margin over 80 is close", p.month_row("I-90", "2025-01", figures(79, whole=0), day(2025, 8, 2), (6, 6))["verdict"], "close")
check("under the floor", p.month_row("I-90", "2025-01", figures(1, n=29), day(2026, 1, 1), (6, 6)), None)
check("longest time judged", p.month_row("I-90", "2025-01", JAN, day(2026, 1, 1), (3, 6))["range"], True)

rows = lambda judged, unknown: [{"verdict": "short"}] * judged + [{"verdict": "cannot tell"}] * unknown
check("usable needs six judged", (p.usable(rows(5, 0)), p.usable(rows(6, 0))), (False, True))
check("usable needs half judged", (p.usable(rows(6, 6)), p.usable(rows(6, 7))), (True, False))

got = p.compare([posting("2023-12-10", 1), posting("2025-01-10", 6)],
                {"as_of": "2026-01-01", "by_month": {"2023-12": JAN, "2025-01": JAN}}, ["I-90", "I-765"])
check("months before the 80% figure left out", [r["month"] for r in got["I-90"]], ["2025-01"])
check("stuck forms left out", "I-765" in got, False)

ts = (pathlib.Path(__file__).resolve().parent.parent / "convex/lib/sampleMonths.ts").read_text()
check("month floor is the site's", p.MONTH_FLOOR, int(re.search(r"MONTH_FLOOR = (\d+)", ts).group(1)))

print("\n".join(FAILED) or "lib_posted_vs_real: ok")
if __name__ == "__main__":
    sys.exit(1 if FAILED else 0)

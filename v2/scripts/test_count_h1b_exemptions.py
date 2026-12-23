#!/usr/bin/env python3
"""The H-1B exemption count (count_h1b_exemptions.py): each LCA once, in its pay band, and a stop on anything unknown."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import count_h1b_exemptions as ex  # noqa: E402

failures = 0


def check(name: str, got, want) -> None:
    global failures
    if got != want:
        failures += 1
    print(f"{'ok  ' if got == want else 'FAIL'} {name}" + ("" if got == want else f": got {got!r}, want {want!r}"))


def refused(name: str, call) -> None:
    try:
        call()
    except ex.Refusal:
        check(name, True, True)
    else:
        check(name, "accepted", "refused")


WAGE = "$60,000 or higher annual wage"
DEGREE = "Masters Degree or higher in related specialty"
BOTH = "Both $60,000 or higher in annual wage and Masters Degree or higher in related specialty"


def lca(case: str, wage: float | None = 90_000, unit: str | None = "YEAR", basis: str | None = WAGE,
        support: str = "Yes", **more) -> dict:
    return {"case_number": case, "case_status": "CERTIFIED", "visa_class": "H-1B", "h1b_dependent": 1, "wage": wage,
            "wage_unit": unit, "support_h1b": support, "statutory_basis": basis, "full_time": "Yes",
            "decision_date": "2026-01-02", **more}


rows = [
    lca("1", 59_999.99, basis=DEGREE),
    lca("2", 60_000),
    lca("3", 48, "HOUR"),                       # 99,840 a year
    lca("4", 100_000, basis=BOTH),
    lca("5", 200_000, basis=None, support="No"),
    lca("6", 25, "HOUR", full_time="No"),       # 52,000 a year on the wage basis, part time
    lca("7", 90_000, "HOUR"),                   # a year's pay filed by the hour
    lca("8", None),
    lca("9", h1b_dependent=0, basis=None, support="N/A"),
    lca("10", visa_class="E-3 Australian"),
    lca("11", case_status="DENIED"),
    lca("12"),
    lca("12", case_status="CERTIFIED - WITHDRAWN", decision_date="2026-06-30"),   # a later file
    lca("2", 160_000, basis=BOTH),              # a later file changes its pay
]
doc = ex.count(iter(rows), 2026, ["f"])
check("each LCA counts once, as its newest file has it", doc["all"],
      {"lcas": 8, "wage": 4, "degree": 1, "both": 2, "none": 1})
check("by yearly pay", [(b["from"], b["under"], b["lcas"]) for b in doc["bands"]],
      [(0, 60_000, 2), (60_000, 100_000, 1), (100_000, 150_000, 1), (150_000, 200_000, 1), (200_000, None, 1)])
check("a wage that can't be a year's pay is in no band", doc["no_pay"]["lcas"], 2)
check("the bands and the unread wages make the whole", sum(b["lcas"] for b in doc["bands"]) + doc["no_pay"]["lcas"],
      doc["all"]["lcas"])
check("under 60,000 on the wage basis, and how many are part time", doc["under_60k_on_wage"], {"lcas": 1, "part_time": 1})
check("the newest decision is the as-of day", doc["decided_through"], "2026-06-30")

check("no exemption claimed", ex.claim("No", None), "none")
refused("a basis in new words stops the run", lambda: ex.claim("Yes", "Wage"))
refused("a yes with no basis stops the run", lambda: ex.claim("Yes", None))
refused("a dependent LCA with no answer stops the run", lambda: ex.claim("N/A", None))
refused("a year with no dependent LCA isn't a zero", lambda: ex.count(iter([rows[8]]), 2026, ["f"]))

Q = "LCA_Disclosure_Data_FY2026_Q{}.xlsx".format
check("files in quarter order", ex.full_year_so_far([Q(2), "LCA_Worksites_FY2026.xlsx", Q(1)], 2026), [Q(1), Q(2)])
refused("a missing quarter stops the run", lambda: ex.full_year_so_far([Q(1), Q(3)], 2026))
refused("another year's files stop the run", lambda: ex.full_year_so_far([Q(1)], 2025))

ex.check_held(doc, 8)
check("the count the table holds is kept beside ours", doc["held"], 8)
refused("over 1% from the table's count stops the run", lambda: ex.check_held(doc, 9))
refused("a table with no flags stops the run", lambda: ex.check_held(doc, 0))

print(f"{failures} failed")
raise SystemExit(1 if failures else 0)

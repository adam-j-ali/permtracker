#!/usr/bin/env python3
"""The denial cuts by fiscal year: they add up to the pooled ones, and a thin year or flag carries no rate."""
from __future__ import annotations

import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_perm_disclosure as ing  # noqa: E402

FAILED = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global FAILED
    print(("PASS " if cond else "FAIL ") + name + (f" - {detail}" if detail and not cond else ""))
    if not cond:
        FAILED += 1


acc = {"riskByYear": defaultdict(ing.year_counts)}
for fy, decided, n, denied, layoff in (("2024", "2024-09-30", 150, 15, 120), ("2025", "2025-03-02", 200, 10, 5),
                                       ("2023", "2023-09-30", 40, 4, 40)):
    for i in range(n):
        ing.count_year(acc, fy, decided, int(i < denied), "CA", "15-1252", (("layoff", i < layoff),))
years = ing.denial_years(acc, ["15-1252", "11-1111"])["years"]
check("a year under the floor carries nothing", sorted(years) == ["2024", "2025"], str(sorted(years)))
for key, want in (("states", "CA"), ("jobs", "15-1252")):
    got = [sum(y[key][want]) for y in acc["riskByYear"].values()]
    check(f"the {key} add up to every decided case", sum(got) == 390, str(got))
check("the years add up to the pooled baseline",
      sum(y["decided"] for y in acc["riskByYear"].values()) == 390 and sum(y["denied"] for y in acc["riskByYear"].values()) == 29)
check("a flag with too few decisions that year carries no rate", years["2025"]["byFlag"] == []
      and years["2024"]["byFlag"] == [{"bucket": "layoff", "decided": 120, "denied": 15, "denialRate": 12.5}], str(years["2024"]["byFlag"]))
check("a year stopping before late September is unfinished", years["2024"]["finished"] and not years["2025"]["finished"])

# The old form asked about ownership and a family tie in one question, so its yes never counts as a family tie; a blank
# is never an answer.
old = dict(ing.declared_flags({"ownership": "Y", "fulltime": "Y"}))
new = dict(ing.declared_flags({"ownership": "N", "family_tie": "Yes", "fulltime": "N"}))
check("an old form's combined yes is ownership alone", old == {"layoff": False, "ownership": True, "familyTie": False, "partTime": False}, str(old))
check("the new form's family tie is its own", new == {"layoff": False, "ownership": False, "familyTie": True, "partTime": True}, str(new))
check("a blank is no answer", not any(dict(ing.declared_flags({})).values()))
check("every flag has its rule", [k for k, _ in ing.declared_flags({})] == ing.RISK_FLAGS)

print(f"\n{FAILED} failed")
sys.exit(1 if FAILED else 0)

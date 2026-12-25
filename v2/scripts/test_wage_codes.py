#!/usr/bin/env python3
"""What DOL set for each job code employers suggested (lib_wage_codes.py): the grouping rule.

    python3 scripts/test_wage_codes.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_wage_codes as wc  # noqa: E402

failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    if not ok:
        failures += 1
        print("  FAIL", what)


def row(suggested="15-1299.09", set_to="13-1082", wage=100_000, state="TX", level="II", employer=None, visa="PERM", **over) -> dict:
    row.n += 1
    return {"visa_class": visa, "suggested_soc": suggested, "suggested_title": f"Title of {suggested}", "soc_code": set_to,
            "soc_title": f"Name of {set_to}", "wage": wage, "wage_unit": "YEAR", "wage_source": "OEWS (All Industries)",
            "worksite_state": state, "wage_level": level, "employer_slug": employer or f"e{row.n}",
            "decision_date": "2026-09-30", **over}


row.n = 0


def build(rows) -> dict:
    tally = wc.Tally()
    for r in rows:
        tally.see(r)
    return tally.to_doc("PW_Disclosure_Data_FY2026_Q4.xlsx", 2026)


def main() -> int:
    # Only the two columns DOL published count: a wage request for another visa, or one missing either code, is left out.
    doc = build([row() for _ in range(50)] + [row(visa="H-1B"), row(suggested=None), row(set_to=None), row(suggested="see attached")])
    check(doc["requests"] == 50 and doc["codes"]["15-1299.09"]["n"] == 50, f"who counts: {doc['requests']}")

    # The ending O*NET adds is no change: 15-1252.00 set as 15-1252 was kept, and each ending keeps a record of its own.
    doc = build([row("15-1252.00", "15-1252") for _ in range(60)] + [row("15-1299.08", "15-1211") for _ in range(50)])
    check(doc["kept"] == 60 and doc["requests"] == 110, f"a dropped ending isn't a change: {doc['kept']}")
    check(set(doc["codes"]) == {"15-1252.00", "15-1299.08"}, "endings kept apart")

    # The floor: 50 gives a record, 49 gives its count alone.
    doc = build([row("11-1011.00", "11-1011") for _ in range(49)] + [row("11-1021.00", "11-1021") for _ in range(50)])
    check(set(doc["codes"]) == {"11-1021.00"} and doc["under"] == {"11-1011.00": 49}, f"the floor: {doc['under']}")

    # Five codes at most, each with ten or more; everything else is one sum, and the counts add up.
    sizes = {"13-1082": 40, "11-3021": 30, "15-1211": 20, "15-1252": 15, "11-2021": 12, "15-2051": 11, "13-1111": 9}
    entry = build([row(set_to=s) for s, n in sizes.items() for _ in range(n)])["codes"]["15-1299.09"]
    check([o["soc"] for o in entry["set"]] == ["13-1082", "11-3021", "15-1211", "15-1252", "11-2021"], f"largest first: {entry['set']}")
    check(entry["other"] == 20 and sum(o["n"] for o in entry["set"]) + entry["other"] == entry["n"] == 137, "the counts add up")
    entry = build([row() for _ in range(50)] + [row(set_to="11-3021") for _ in range(9)])["codes"]["15-1299.09"]
    check(len(entry["set"]) == 1 and entry["other"] == 9, "nine requests aren't a bar of their own")

    # The wage difference: within one state and level, ten on each side, in three such pairs, against the commonest answer.
    def pay(cells: int, each: int = 10, states=("TX", "CA", "NY", "WA"), **over):
        rows = [row(state=s, wage=100_000) for s in states[:cells] for _ in range(20)]
        rows += [row(set_to="11-3021", state=s, wage=170_000, **over) for s in states[:cells] for _ in range(each)]
        return build(rows)["codes"]["15-1299.09"]["set"]
    check(pay(3)[1].get("pay") == 70 and "pay" not in pay(3)[0], f"seventy percent more: {pay(3)}")
    check("pay" not in pay(2)[1], "two pairs aren't enough")
    check("pay" not in pay(3, each=9)[1], "nine on a side aren't enough")
    check("pay" not in pay(3, wage_source="Survey")[1], "a survey's wage isn't compared")
    # A code set only in dear states isn't dearer for that: each comparison stays inside its own state and level.
    rows = [row(state=s, wage=w) for s, w in (("TX", 100_000), ("CA", 200_000), ("NY", 150_000), ("MS", 50_000)) for _ in range(20)]
    rows += [row(set_to="11-3021", state=s, wage=w) for s, w in (("TX", 100_000), ("CA", 200_000), ("NY", 150_000)) for _ in range(15)]
    check(build(rows)["codes"]["15-1299.09"]["set"][1].get("pay") == 0, "the same pay in each state is no difference")

    # One employer over half of a code's requests is said, never named.
    doc = build([row(employer="acme") for _ in range(30)] + [row() for _ in range(25)])
    check(doc["codes"]["15-1299.09"]["oneEmployer"] is True, "one employer over half")
    check("acme" not in json.dumps(doc), "an employer's name is in the figures")
    doc = build([row(employer="acme") for _ in range(25)] + [row() for _ in range(25)])
    check("oneEmployer" not in doc["codes"]["15-1299.09"], "half isn't over half")

    # A new fiscal year's first file waits until it holds half as many requests; the same year's always replaces.
    old = {"fiscalYear": 2026, "requests": 1000}
    check(not wc.replaces(old, {"fiscalYear": 2027, "requests": 499}), "a thin new year replaced a full one")
    check(wc.replaces(old, {"fiscalYear": 2027, "requests": 500}), "half as many")
    check(wc.replaces(old, {"fiscalYear": 2026, "requests": 10}) and wc.replaces(None, {"fiscalYear": 2026, "requests": 1}), "same year, or none yet")
    check(not wc.replaces(old, {"fiscalYear": 2025, "requests": 5000}), "an older year replaced a newer one")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

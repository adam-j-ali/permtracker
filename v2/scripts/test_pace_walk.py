"""Late December's slowdown (lib_pace_walk.py): the shared fixture's answers, and the rules behind them."""
from __future__ import annotations

import json
import pathlib
import sys
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_pace_walk import days_for, season_factor, year_end_days  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else f"  {detail}"))
    if not ok:
        failures.append(name)


fx = json.loads((pathlib.Path(__file__).resolve().parent / "fixtures" / "pace_walk.json").read_text())
for c in fx["yearEnd"]:
    got = year_end_days(date.fromisoformat(c["today"]), c["cases"], c["rate"])
    check(f"{c['cases']} cases at {c['rate']} a day from {c['today']}: late December adds {c['days']}", got == c["days"], str(got))
for f in fx["factors"]:
    check(f"{f['date']} counts {f['factor']} of a normal weekday", season_factor(date.fromisoformat(f["date"])) == f["factor"])

# A wait that ends before December 21 is the flat pace exactly: the window's holidays stand for the ones ahead.
check("a wait over Thanksgiving is the cases over the pace, nothing added", days_for(date(2026, 11, 3), 12_000, 544) == 22)
# The same ten days' work takes longer across Christmas than in March.
march = days_for(date(2027, 3, 1), 5_440, 544)
xmas = days_for(date(2026, 12, 18), 5_440, 544)
check("ten days' work in March takes ten days", march == 10, str(march))
check("the same work across Christmas takes longer", xmas > march, f"{xmas} vs {march}")
check("no rate adds nothing", year_end_days(date(2026, 11, 3), 100, 0) == 0)

print(f"\n  {len(failures)} failure(s)")
sys.exit(1 if failures else 0)

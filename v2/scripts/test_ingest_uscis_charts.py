"""Tests for ingest_uscis_charts.py: each month's chart from its own sentence, and what's refused."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_uscis_charts as charts  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def refused(html: str) -> str:
    try:
        charts.chart_months(html)
    except charts.Refusal as exc:
        return str(exc)
    return ""


def notice(month: str, employment: str, family: str) -> str:
    said = "For all {} preference categories, you must use the&nbsp; {} chart in the Department of State Visa Bulletin for " + month + "."
    return (f"<h2>USCIS {month} Adjustment of Status Filing Charts</h2><p>{said.format('family-sponsored', family)}</p>"
            f"<p>{said.format('employment-based', employment)}</p>")


HELD = charts.HELD.read_text(encoding="utf-8")
check(charts.chart_months(HELD) == {(m, k): "filing" for m in ("2026-10", "2026-11") for k in ("employment", "family")},
      "USCIS's own page of Oct 31 2026 gives October and November")
two = charts.chart_months(notice("September 2026", "Final Action Dates", "Dates for Filing"))
check(two == {("2026-09", "employment"): "final", ("2026-09", "family"): "filing"}, "the two kinds of filing are told apart")
check("no chart could be read for 2026-12" in refused("<h2>USCIS December 2026 Adjustment of Status Filing Charts</h2>"),
      "a heading alone gives no chart")
check("two charts" in refused(notice("December 2026", "Final Action Dates", "Dates for Filing")
                              + notice("December 2026", "Dates for Filing", "Dates for Filing")), "two answers for one month are refused")
check("heads no month" in refused("<p>Just a moment...</p>"), "a page that isn't the notice is refused")
check(charts.fiscal_year("2026-10") == 2027 and charts.fiscal_year("2026-09") == 2026, "October opens the fiscal year")
check(charts.changes({("2026-12", "family"): "final", ("2027-01", "family"): "final"}, {("2026-12", "family"): "filing", ("2027-01", "family"): "final"})
      == {("2026-12", "family"): "final"}, "a changed answer is written and a repeated one isn't")

if FAILS:
    sys.exit(f"{len(FAILS)} failed")
print("all passed")

"""Family-based timelines never count in employment-based figures (the owner's rule, Nov 26 2026). The overall summary
("all") reads employment cases for every step but the consulate's, which covers every visa category as the consulate
pages do; family cases get a summary of their own ("family")."""
from __future__ import annotations

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lib_reported_summary as rs  # noqa: E402

TODAY = dt.date(2026, 11, 19)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def ago(days: int) -> str:
    return (TODAY - dt.timedelta(days=days)).isoformat()


def i485(filed_ago: int, took: int, category: str) -> dict:
    return {"i485_receipt": ago(filed_ago), "i485_decided": ago(filed_ago - took), "i485_decision": "approved",
            "as_of": ago(filed_ago - took), "category": category}


def consular(done_ago: int, took: int, category: str) -> dict:
    return {"nvc_complete": ago(done_ago), "consular_interview": ago(done_ago - took), "as_of": ago(done_ago - took),
            "category": category}


def median(summary: dict, sid: str) -> float | None:
    return next((s.get("median") for s in summary["steps"] if s["id"] == sid), None)


def count(summary: dict, sid: str) -> int | None:
    return next((s.get("n") for s in summary["steps"] if s["id"] == sid), None)


cases = ([i485(150 + i, 100, "EB-2") for i in range(40)] + [i485(350 + i, 300, "Family") for i in range(40)]
         + [consular(120 + i, 60, "Family") for i in range(30)] + [consular(120 + i, 90, "EB-3") for i in range(30)])
out = rs.all_summaries(cases, TODAY, listed=cases)
emp, fam = out["all"], out.get("family")
check(median(emp, "i485-gc") == 100, f"the overall I-485 figure counts employment cases only: {median(emp, 'i485-gc')}")
check(fam is not None and median(fam, "i485-gc") == 300, f"family cases have their own figures: {fam and median(fam, 'i485-gc')}")
both = median(emp, "nvc-interview")
check(both is not None and 60 <= both <= 90, f"the consulate step still covers every visa category, as its pages do: {both}")
check(median(fam, "nvc-interview") == 60 if fam else False, "the family summary's consulate step reads family cases alone")
check(rs.summarize([c for c in cases if c["category"] != "Family"], TODAY)["headline"] == emp["headline"],
      "the headline counts employment cases only")

# A report whose basis is unclear (a post naming a family petition and an employment one as its own, the outside review's
# Dec 12 2026 item) counts in neither group's figures, nor its office's, until a source gives its category.
unclear = [{**i485(550 + i, 500, ""), "category": None, "basis": "unclear", "office": "TAM"} for i in range(40)]
plain = [{**i485(150 + i, 100, ""), "category": None, "office": "TAM"} for i in range(40)]
out2 = rs.all_summaries(cases + unclear + plain, TODAY, listed=cases + unclear + plain)
check(count(out2["all"], "i485-gc") == 80, f"unclear reports stay out of the employment figures: {count(out2['all'], 'i485-gc')}")
check(count(out2["family"], "i485-gc") == 40, f"and out of the family figures: {count(out2['family'], 'i485-gc')}")
office = out2.get("office:TAM")
check(office is not None and office["cases"] == 40 and "office-family:TAM" not in out2,
      f"and out of their office's figures, either group: {office and office['cases']}")
named = [{**c, "category": "EB-2"} for c in unclear]
out3 = rs.all_summaries(cases + named, TODAY, listed=cases + named)
check(count(out3["all"], "i485-gc") == 80, f"a category from any source places it: {count(out3['all'], 'i485-gc')}")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)

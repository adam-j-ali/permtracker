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


cases = ([i485(150 + i, 100, "EB-2") for i in range(40)] + [i485(350 + i, 300, "Family") for i in range(40)]
         + [consular(120 + i, 60, "Family") for i in range(30)] + [consular(120 + i, 90, "EB-3") for i in range(30)])
out = rs.all_summaries(cases, TODAY)
emp, fam = out["all"], out.get("family")
check(median(emp, "i485-gc") == 100, f"the overall I-485 figure counts employment cases only: {median(emp, 'i485-gc')}")
check(fam is not None and median(fam, "i485-gc") == 300, f"family cases have their own figures: {fam and median(fam, 'i485-gc')}")
both = median(emp, "nvc-interview")
check(both is not None and 60 <= both <= 90, f"the consulate step still covers every visa category, as its pages do: {both}")
check(median(fam, "nvc-interview") == 60 if fam else False, "the family summary's consulate step reads family cases alone")
check(rs.summarize([c for c in cases if c["category"] != "Family"], TODAY)["headline"] == emp["headline"],
      "the headline counts employment cases only")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)

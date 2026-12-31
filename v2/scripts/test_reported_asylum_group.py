#!/usr/bin/env python3
"""Asylum is a third group in the merge: an asylum case moves no employment or family figure, no place's, no reader's own
time frame, and is never a listed row, whatever dates it carries. A category the build doesn't know counts in no group."""
from __future__ import annotations

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import lib_reported_steps as st  # noqa: E402
import lib_reported_updates as u  # noqa: E402
import lib_reported_summary as rs  # noqa: E402
from lib_reported_cases import FIELDS  # noqa: E402

TODAY = dt.date(2026, 11, 19)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def ago(days: int) -> str:
    return (TODAY - dt.timedelta(days=days)).isoformat()


def case(i: int, category: str | None, wait: int) -> dict:
    """A case with a day on every kind of step, at an office, a center and a consulate."""
    return {"category": category, "chargeability": "India", "office": "SFV", "center": "TSC", "post": "mumbai", "as_of": ago(2),
            "priority_date": "2024-03", "i140_receipt": ago(500 + i), "i140_decided": ago(500 + i - wait), "i140_decision": "approved",
            "i130_receipt": ago(300 + i), "i130_decided": ago(300 + i - wait), "i130_decision": "approved",
            "i485_receipt": ago(200 + i), "biometrics": ago(170 + i), "ead": ago(200 + i - wait), "ap": ago(200 + i - wait),
            "interview": ago(200 + i - wait), "i485_decided": ago(200 + i - wait), "i485_decision": "approved",
            "nvc_complete": ago(200 + i), "consular_interview": ago(200 + i - wait), "visa_issued": ago(199 + i - wait),
            "consular_outcome": "issued"}


def everything(cases: list[dict]) -> dict:
    return {**rs.all_summaries(cases, TODAY, reports=[]), **rs.step_days(cases, TODAY), **rs.place_days(cases, TODAY)}


green = [case(i, "EB-2", 90) for i in range(40)] + [case(i, "Family", 120) for i in range(40)]
asylum = [case(i, "Asylum", 5) for i in range(60)]
before = everything(green)
after = everything(green + asylum)
moved = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
check(len(before) > 20 and before["since-pause"]["posts"] != [], f"the green card cases fill the figures: {len(before)} summaries")
check(not moved, f"60 asylum cases with every date move none of them: {moved[:8]}")

# The same cases under no category still count as employment ones, so the check above can see a leak.
check(everything(green + [{**c, "category": None} for c in asylum])["all"] != before["all"], "the same dates under no category do move them")

check(rs.case_basis({"category": "Asylum"}) == "asylum", "asylum is its own group")
posted = {**{f: None for f in FIELDS}, "id": "c1", "shows": True, "adds_nothing": False, **case(1, "Asylum", 90),
          "sources": [{"source": "reddit", "key": "k", "shows": True}]}
check(st.derived(posted)["listed"] == 0 and not st.step_rows([posted], TODAY), "an asylum case is never a listed row, even one posted in public")
check(st.derived({**posted, "category": "EB-2"})["listed"] == 1, "the same post about a green card case is")

shared = {"id": "t1", "public": True, "updatedAt": 1795118400000, "category": "asylum", "i485FiledOn": "2026-06-12",
          "accountEvents": [{"on": "2026-07-08", "form": "I-485", "code": "FTA0"}]}
check(rs.case_basis(b.timeline_record(shared)) == "asylum", "a shared asylum timeline joins as asylum")
check(rs.case_basis(b.timeline_record({**shared, "category": "a-later-one"})) is None, "a category this build doesn't know counts in no group")
check(rs.case_basis(b.timeline_record({**shared, "category": None})) == "employment", "a timeline with none still reads as employment")
check(u.timeline_events([shared]) == [] and len(u.timeline_events([{**shared, "category": "eb2"}])) == 1,
      "its account updates stay out of the codes' figures")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)

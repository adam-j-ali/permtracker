#!/usr/bin/env python3
"""recruitment_summary from a handful of rows: steps and notice methods counted
per case, one paper under several spellings counted once per case, the lead
times by the ingest's own percentile, and a row with no record left out."""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_recruitment as br  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"{'ok  ' if ok else 'FAIL'} {name}: {got!r}" + ("" if ok else f" (want {want!r})"))
    if not ok:
        FAILED.append(name)


def row(**over) -> dict:
    base = {"case_number": "G-1", "received_date": "2025-04-20", "decision_date": "2026-05-01", "state": "WA",
            "job_order_start": "2025-01-05", "job_order_end": "2025-02-04", "ad1": "2025-01-05", "ad2": "2025-01-12",
            "paper1": "The Seattle Times", "paper2": "SEATTLE TIMES", "ad_type": "Newspaper of General Circulation",
            "sunday_edition": "Y", "recr_steps": json.dumps({"job_search_website": ["2025-01-06", "2025-02-06"]}),
            "notice": "posted,electronic"}
    base.update(over)
    return base


def main() -> int:
    doc = br.summarise([
        row(),
        row(case_number="G-2", state="CA", paper1="San Francisco Chronicle", paper2="San Francisco Chronicle",
            recr_steps=None, notice="posted", received_date="2025-03-06"),
    ])
    steps = {s["id"]: s["n"] for s in doc["steps"]}
    notice = {m["id"]: m["n"] for m in doc["notice"]}
    check("cases with a record", doc["cases"], 2)
    check("a step counted once per case", steps["job_search_website"], 1)
    check("every step listed, used or not", len(doc["steps"]), 10)
    check("notice methods", (notice["posted"], notice["electronic"]), (2, 1))
    check("one paper under two spellings, once per case",
          [(p["key"], p["n"]) for p in doc["papers"]], [("san francisco chronicle", 1), ("seattle times", 1)])
    check("each state's own papers", sorted(doc["byState"]), ["CA", "WA"])
    check("first step to filing, by the ingest's percentile", doc["lead"]["firstStep"]["p50"], 82)
    check("the newest decision dates the doc", doc["asOf"], "2026-05-01")
    # Months: 100 cases each for March and April 2025, the newest decisions on cases filed Sep 30, 2025, so a month
    # counts up to 180 days before that (Apr 3): March is whole, April isn't.
    def many(month: str, received: str) -> list[dict]:
        return [row(job_order_start=f"{month}-03", ad1=f"{month}-09", ad2=f"{month}-16", recr_steps=None, status="Certified",
                    days=400, received_date=received, decision_date="2026-08-01") for _ in range(100)]
    last = [row(received_date="2025-09-30", decision_date="2026-09-20", job_order_start="2025-06-01", ad1=None, ad2=None, recr_steps=None)]
    months = br.recruitment_months(many("2025-03", "2025-06-01") + many("2025-04", "2025-07-01") + last)
    check("a month counts once its cases could all be decided", [m["month"] for m in months], ["2025-03"])
    check("its first step to filing and its outcomes", (months[0]["to_filing_p50"], months[0]["certified"], months[0]["to_decision_p50"]), (90, 100, 400))
    # Groups: Washington has the 300 a state needs and Oregon doesn't, so Oregon counts in the whole country alone.
    def filed(state: str, n: int, lead: int, status: str = "Certified") -> list[tuple]:
        return [(state, lead, status.lower())] * n
    old = [{"month": f"2024-{m:02d}", "rows": filed("WA", 50, 10)} for m in (1, 2)]
    new = [{"month": f"2024-{m:02d}", "rows": filed("WA", 30, 90) + filed("OR", 5, 150, "Denied") + filed("", 1, 150)} for m in range(3, 13)]
    waits = br.waits_doc(old[:1] + old + new, "2026-09-20")
    check("the newest twelve months pooled", (waits["from"], waits["to"]), ("2024-01", "2024-12"))
    check("a state with enough cases, and the country", {k: (v[0], v[1][5], v[2], v[3]) for k, v in waits["groups"].items()},
          {"": (460, 90, 410, 50), "WA": (400, 90, 400, 0)})
    # The write itself: the old rows go and the new ones come in one transaction, so a reader never sees the table empty.
    from lib_db import query_rows
    from lib_sqlite_shim import SqliteTurso
    db, sent = SqliteTurso(), []
    real = db.pipeline
    db.pipeline = lambda requests, **kw: (sent.append([r["type"] for r in requests]), real(requests, **kw))[1]
    for start in (2000, 2010):
        br.write_months(db, [{**months[0], "month": f"{start + i // 12}-{i % 12 + 1:02d}"} for i in range(250)])
    check("250 months replace the old ones, each time in one request that lands whole",
          (sent, query_rows(db, f"SELECT COUNT(*), MIN(month) FROM {br.MONTHS_TABLE}")),
          ([["batch", "close"]] * 2, [["250", "2010-01"]]))
    print(f"{len(FAILED)} failure(s)")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())

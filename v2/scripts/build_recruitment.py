#!/usr/bin/env python3
"""Where and when PERM employers recruit, from DOL's own Form 9089 Section H.

Writes `perm_docs['recruitment_summary']`, which /perm-recruitment reads: how
many cases carry the record, the share using each additional step and each
notice method, the newspapers that carry the most Sunday ads (nationally and
in each state), and how long before filing the recruiting began and ended.
Each employer's, law firm's and occupation's own figures are facets, built by
build_entity_detail.py in the same pass as their others.

Every figure counts decided cases DOL published (`perm_cases`), and only the
new form (filed from June 2023) carries the record; the old form's columns are
named differently and aren't read. Percentiles are the ingest's own
(`ingest_perm_disclosure.percentile`), so a median here is computed exactly as
every other median on the site.

Usage:
    python3 scripts/build_recruitment.py            # rebuild the doc
    python3 scripts/build_recruitment.py --dry-run  # read and report only
"""
from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import re
import sys
import time
from collections import Counter, defaultdict

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ingest_perm_disclosure import percentile  # noqa: E402
from lib_days import day_of, days_between  # noqa: E402
from lib_mailed_cases import is_mailed  # noqa: E402
from lib_db import Database, nothing_read, record_run, rows_of, run_stmts, stmt, write_doc  # noqa: E402
from lib_recruitment import LEAD_BANDS, NOTICE, STEPS, case_papers, lead_band, step_starts, steps_of  # noqa: E402
from lib_step_peers import marks  # noqa: E402

DOC_KEY = "recruitment_summary"
COLS = ["case_number", "received_date", "decision_date", "state", "job_order_start", "job_order_end",
        "ad1", "ad2", "paper1", "paper2", "ad_type", "sunday_edition", "recr_steps", "notice", "status", "days"]
PAGE = 50_000
# Newspapers listed nationally, and in each state.
TOP_PAPERS = 25
TOP_STATE_PAPERS = 10
# The percentiles each lead-time figure prints.
POINTS = (10, 25, 50, 75, 90)


def log(msg: str) -> None:
    print(msg, flush=True)


def read(db: Database):
    """Every case with a recruitment record, in pages of case number."""
    after = ""
    while True:
        page = rows_of(db.execute(
            f"SELECT {','.join(COLS)} FROM perm_cases WHERE case_number > ? "
            "AND (job_order_start IS NOT NULL OR paper1 IS NOT NULL OR recr_steps IS NOT NULL) "
            "ORDER BY case_number LIMIT ?", [after, PAGE]))
        for r in page:
            yield dict(zip(COLS, r))
        if len(page) < PAGE:
            return
        after = str(page[-1][0])


def summarise(rows) -> dict:
    """The doc, from an iterable of rows. Pure, for the test."""
    n = 0
    steps, notice, ad_types, sunday = Counter(), Counter(), Counter(), Counter()
    papers, votes = Counter(), defaultdict(Counter)
    by_state: dict[str, Counter] = defaultdict(Counter)
    lead = {"firstStep": [], "lastStep": [], "secondAd": [], "jobOrderEnd": []}
    bands = Counter()
    newest = ""
    for r in rows:
        n += 1
        newest = max(newest, str(r.get("decision_date") or "")[:10])
        for s in steps_of(r.get("recr_steps")):
            steps[s] += 1
        for m in (r.get("notice") or "").split(","):
            if m:
                notice[m] += 1
        if r.get("ad_type"):
            ad_types[r["ad_type"]] += 1
        if r.get("sunday_edition"):
            sunday[r["sunday_edition"]] += 1
        for k, raw in case_papers(r).items():
            papers[k] += 1
            votes[k][raw] += 1
            if r.get("state"):
                by_state[r["state"]][k] += 1
        starts = step_starts(r)
        received = r.get("received_date")
        if starts:
            lead["firstStep"].append(days_between(day_of(starts[0]), day_of(received)))
            lead["lastStep"].append(days_between(day_of(starts[-1]), day_of(received)))
            b = lead_band(received, starts[0])
            if b:
                bands[b] += 1
        lead["secondAd"].append(days_between(day_of(r.get("ad2")), day_of(received)))
        lead["jobOrderEnd"].append(days_between(day_of(r.get("job_order_end")), day_of(received)))

    def label(k: str) -> str:
        return votes[k].most_common(1)[0][0]

    def ranked(c: Counter, top: int) -> list[dict]:
        return [{"key": k, "label": label(k), "n": v} for k, v in sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[:top]]

    def spread(values: list) -> dict | None:
        vals = [v for v in values if v is not None]
        return {"n": len(vals), **{f"p{p}": percentile(vals, p) for p in POINTS}} if vals else None

    return {
        "asOf": newest or None,
        "cases": n,
        "steps": [{"id": s["id"], "n": steps[s["id"]]} for s in STEPS],
        "notice": [{"id": m["id"], "n": notice[m["id"]]} for m in NOTICE],
        "adTypes": [{"label": k, "n": v} for k, v in ad_types.most_common()],
        "sundayEdition": dict(sunday),
        "lead": {k: spread(v) for k, v in lead.items()},
        "leadBands": [{"id": b["id"], "n": bands[b["id"]]} for b in LEAD_BANDS],
        "papers": ranked(papers, TOP_PAPERS),
        "paperSpellings": sum(len(v) for v in votes.values()),
        "byState": {st: ranked(c, TOP_STATE_PAPERS) for st, c in sorted(by_state.items())},
    }


# One row for each month recruiting began, for the master search's list and the line on a case's recruitment step.
MONTHS_TABLE = "perm_recruitment_months"
MONTHS_SCHEMA = f"""CREATE TABLE IF NOT EXISTS {MONTHS_TABLE} (
    month TEXT PRIMARY KEY, cases INTEGER NOT NULL, certified INTEGER NOT NULL, denied INTEGER NOT NULL,
    withdrawn INTEGER NOT NULL, to_filing_p25 INTEGER, to_filing_p50 INTEGER, to_filing_p75 INTEGER,
    to_decision_p50 INTEGER)"""
MONTHS_COLS = ["month", "cases", "certified", "denied", "withdrawn", "to_filing_p25", "to_filing_p50", "to_filing_p75",
               "to_decision_p50"]
# The new form's first filings: the cases that recruited before it are only its slowest, never their month's.
NEW_FORM_FROM = "2023-06"
# The longest a filing may follow its first recruitment step: the 180 days of 20 CFR 656.17(e).
FILE_WITHIN_DAYS = 180
# The days from the first step to filing by worksite state, for a case's own recruitment beside them
# (src/lib/stepPeers.ts): the state moves the wait more than the month does.
WAITS_KEY = "recruitment_waits"
# The newest of the counted months it pools, and the fewest cases a state stands on its own with.
WAITS_MONTHS = 12
STATE_MIN = 300
STATE = re.compile(r"[A-Z]{2}")
# Fewer cases than this and a month is left out.
MONTH_MIN = 100


def recruitment_months(rows) -> list[dict]:
    """Each month recruiting began, once its cases are nearly all decided. Pure, for the test.

    DOL's file holds decided cases only, so a recent month holds just its fastest. A month counts once every case that
    recruited in it could have been filed (180 days) by the filing day DOL was deciding in the file's newest month,
    that month's median.
    """
    by_month: dict[str, dict] = {}
    newest: dict[str, list[str]] = defaultdict(list)
    for r in rows:
        received, decided = day_of(r.get("received_date")), day_of(r.get("decision_date"))
        # A mailed application's received day is the day DOL typed it in, so nothing here can be measured from it.
        if not received or not decided or is_mailed(str(received)[:10], day_of(r.get("job_order_start"))):
            continue
        newest[str(decided)[:7]].append(str(received)[:10])
        starts = step_starts(r)
        lead = days_between(day_of(starts[0]), received) if starts else None
        if lead is None or lead < 0:
            continue
        m = by_month.setdefault(str(starts[0])[:7], {"lead": [], "wait": [], "status": Counter(), "rows": []})
        m["lead"].append(lead)
        status = str(r.get("status") or "").split("-")[0].strip().lower()
        m["status"][status] += 1
        m["rows"].append((str(r.get("state") or ""), lead, status))
        if r.get("days") is not None and not str(r.get("status") or "").lower().startswith("withdrawn"):
            m["wait"].append(int(r["days"]))
    if not newest:
        return []
    filed = sorted(newest[max(newest)])
    through = datetime.date.fromisoformat(filed[(len(filed) - 1) // 2]) - datetime.timedelta(days=FILE_WITHIN_DAYS)
    out = []
    for month in sorted(by_month):
        y, mo = int(month[:4]), int(month[5:7])
        end = datetime.date(y + mo // 12, mo % 12 + 1, 1) - datetime.timedelta(days=1)
        d = by_month[month]
        if month < NEW_FORM_FROM or end > through or len(d["lead"]) < MONTH_MIN:
            continue
        out.append({"month": month, "cases": len(d["lead"]), "certified": d["status"]["certified"],
                    "denied": d["status"]["denied"], "withdrawn": d["status"]["withdrawn"],
                    **{f"to_filing_p{p}": percentile(d["lead"], p) for p in (25, 50, 75)},
                    "to_decision_p50": percentile(d["wait"], 50) if d["wait"] else None, "rows": d["rows"]})
    return out


def waits_doc(months: list[dict], as_of: str) -> dict:
    """The newest of those months together, as the groups a case's own days are set beside: each worksite state with
    enough cases, and "" for the whole country, as [cases, days at each of MARKS, certified, denied]."""
    pooled = months[-WAITS_MONTHS:]
    by: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for state, lead, status in (r for m in pooled for r in m["rows"]):
        by[""].append((lead, status))
        if STATE.fullmatch(state):
            by[state].append((lead, status))

    def group(cases: list[tuple[int, str]]) -> list:
        ends = Counter(status for _, status in cases)
        return [len(cases), marks([lead for lead, _ in cases]), ends["certified"], ends["denied"]]
    return {"asOf": as_of, "from": pooled[0]["month"], "to": pooled[-1]["month"],
            "groups": {k: group(v) for k, v in sorted(by.items()) if not k or len(v) >= STATE_MIN}}


def write_months(db: Database, months: list[dict]) -> None:
    """The table, replaced whole in one batch: a reader sees the old rows or the new ones."""
    db.execute(MONTHS_SCHEMA)
    marks = ",".join("?" * len(MONTHS_COLS))
    run_stmts(db, [stmt(f"DELETE FROM {MONTHS_TABLE}"),
                   *[stmt(f"INSERT INTO {MONTHS_TABLE} ({','.join(MONTHS_COLS)}) VALUES ({marks})",
                          [m[c] for c in MONTHS_COLS]) for m in months]], per_request=len(months) + 1, one_commit=True)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    started = time.time()
    db = Database()
    cases = list(read(db))
    doc = summarise(cases)
    months = recruitment_months(cases)
    first = doc["lead"]["firstStep"] or {}
    log(f"cases with a recruitment record {doc['cases']:,}; papers {len(doc['papers'])} of "
        f"{doc['paperSpellings']:,} spellings; first step to filing median {first.get('p50')} days")
    log(f"recruitment months {len(months)}" + (f", {months[0]['month']} to {months[-1]['month']}" if months else ""))
    if args.dry_run:
        if months:
            log(json.dumps(waits_doc(months, doc["asOf"]))[:1500])
        log(json.dumps({k: doc[k] for k in ("steps", "leadBands")})[:600])
        return 0
    if not doc["cases"]:
        # DOL's files have carried Section H since the current form, so none is a read that failed: the earlier doc
        # stays rather than being replaced with zeros.
        nothing_read(db, "build_recruitment.py", 0, "no case carries a recruitment record", started_at=started)
        return 0  # the row is red; the load's later steps don't read this one
    # The doc's age is watched by check_precomputed_docs in check_ingest_health.py.
    write_doc(db, DOC_KEY, doc)
    # No month to show is a fault of this read, never a reason to empty the list.
    if months:
        write_months(db, months)
        write_doc(db, WAITS_KEY, waits_doc(months, doc["asOf"]))
    record_run(db, "build_recruitment.py", status="ok", rows_written=1 + len(months),
               note=f"{doc['cases']:,} cases summarised", started_at=started)
    return 0


if __name__ == "__main__":
    sys.exit(main())

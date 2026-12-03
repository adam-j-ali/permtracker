"""LCAs decided each month by DOL's published files, for the LCA step page's pick (/lca-cases).

    python3 scripts/build_lca_decided_months.py                 # read the LCA database, write the document
    python3 scripts/build_lca_decided_months.py --local DIR     # read a local copy (DIR/main.db, lca.db, search.db)
    python3 scripts/build_lca_decided_months.py --print         # print the document, write nothing
    python3 scripts/build_lca_decided_months.py --from-file F   # write a document printed earlier

The page's own record starts with our check's days (October 2026). DOL's files hold decided LCAs back to FY2008
(`lca_cases` FY2020 on, `lca_cases_history` before, a case in both counted once from the newer), so this writes
perm_docs['lca_decided_months']: every month's certified, denied and withdrawn LCAs by the file's decision date, every
visa class the board's check counts. "CERTIFIED - WITHDRAWN" counts as withdrawn, the files' rule on every page
(build_lca_years.py, the case search's buckets); the check's days count the certification itself, so a month read from
the files and one from the check differ by those few (about 3% of the files' LCAs).

Two grouped reads of the whole LCA database: run after each LCA load (flag-disclosure-ingest.yml), never at render.
"""
from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib_db import Database, query_rows, record_run, write_doc  # noqa: E402
from lib_days import today_et  # noqa: E402

KEY = "lca_decided_months"
SCRIPT = "build_lca_decided_months.py"
OUTCOME = ("CASE WHEN case_status = 'CERTIFIED' THEN 'certified' WHEN case_status = 'DENIED' THEN 'denied' "
           "WHEN case_status IN ('WITHDRAWN', 'CERTIFIED - WITHDRAWN') THEN 'withdrawn' END")
ORDER = ("certified", "denied", "withdrawn")


def read_rows(db) -> list[list]:
    """Each month's count by outcome, both files, a case in both read from the newer."""
    month = "substr(decision_date, 1, 7)"
    newer = query_rows(db, f"SELECT {month} AS m, {OUTCOME} AS o, COUNT(*) FROM lca_cases "
                           f"WHERE decision_date IS NOT NULL GROUP BY m, o")
    older = query_rows(db, f"SELECT {month} AS m, {OUTCOME} AS o, COUNT(*) FROM lca_cases_history h "
                           f"WHERE decision_date IS NOT NULL AND NOT EXISTS "
                           f"(SELECT 1 FROM lca_cases c WHERE c.case_number = h.case_number) GROUP BY m, o")
    return [*newer, *older]


def months_doc(rows: list, today: datetime.date) -> dict:
    """Pure: [month, outcome, count] rows to the document, months in order, an outcome outside the three left out."""
    by: dict[str, list[int]] = {}
    for m, o, n in rows:
        if not m or o not in ORDER or len(str(m)) != 7:
            continue
        by.setdefault(str(m), [0, 0, 0])[ORDER.index(o)] += int(n)
    months = [[m, *v] for m, v in sorted(by.items())]
    return {"asOf": today.isoformat(), "through": None, "months": months}


def with_through(doc: dict, db) -> dict:
    """The newest decision date either file holds, so the page knows the last whole month."""
    got = query_rows(db, "SELECT MAX(decision_date) FROM lca_cases")
    return {**doc, "through": str(got[0][0]) if got and got[0][0] else None}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--local", default=None, help="a folder holding main.db, lca.db and search.db")
    ap.add_argument("--print", dest="print_only", action="store_true", help="print the document, write nothing")
    ap.add_argument("--from-file", default=None, help="write a document printed earlier")
    args = ap.parse_args()
    started = int(time.time() * 1000)
    if args.from_file:
        doc = json.loads(pathlib.Path(args.from_file).read_text())
        if not isinstance(doc.get("months"), list) or len(doc["months"]) < 12 or not doc.get("through"):
            print("not a whole document; nothing written", file=sys.stderr)
            return 1
        db = Database()
    else:
        if args.local:
            from lib_local_db import LocalDatabase  # noqa: PLC0415 - only a local build needs it
            d = pathlib.Path(args.local)
            db = LocalDatabase(d / "main.db", d / "lca.db", d / "search.db")
        else:
            db = Database()
        doc = with_through(months_doc(read_rows(db), today_et()), db)
        if args.print_only:
            print(json.dumps(doc, separators=(",", ":")))
            return 0
    if not doc["months"]:
        record_run(db, SCRIPT, status="failed", rows_written=0, note="no decided LCA in either file", started_at=started)
        return 1
    write_doc(db, KEY, doc)
    note = f"{len(doc['months'])} months, {doc['months'][0][0]} to {doc['months'][-1][0]}, through {doc['through']}"
    record_run(db, SCRIPT, status="ok", rows_written=1, note=note, started_at=started)
    print(note)
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""build_lca_decided_months.py: LCAs decided each month by DOL's published files, for the LCA step page's pick before
our check's own days begin. Run: python3 scripts/test_build_lca_decided_months.py"""
from __future__ import annotations

import datetime
import pathlib
import sqlite3
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from build_lca_decided_months import KEY, months_doc, read_rows, with_through  # noqa: E402
from lib_local_db import LocalDatabase  # noqa: E402

fails: list[str] = []


def check(name: str, ok: bool, got=None) -> None:
    print(("  ok   " if ok else "  FAIL ") + name + ("" if ok else f"  (got {got!r})"))
    if not ok:
        fails.append(name)


with tempfile.TemporaryDirectory() as tmp:
    d = pathlib.Path(tmp)
    lca = sqlite3.connect(d / "lca.db")
    for t in ("lca_cases", "lca_cases_history"):
        lca.execute(f"CREATE TABLE {t} (case_number TEXT PRIMARY KEY, case_status TEXT, decision_date TEXT)")
    lca.executemany("INSERT INTO lca_cases VALUES (?, ?, ?)", [
        ("I-200-1", "CERTIFIED", "2026-09-03"), ("I-200-2", "CERTIFIED - WITHDRAWN", "2026-09-10"),
        ("I-200-3", "DENIED", "2026-09-11"), ("I-200-4", "WITHDRAWN", "2026-08-02"),
        ("I-200-5", "CERTIFIED", "2026-08-31"), ("I-200-6", "CERTIFIED", None), ("I-200-7", "INVALIDATED", "2026-09-01"),
        ("I-200-8", "CERTIFIED", "2019-10-01"),
    ])
    lca.executemany("INSERT INTO lca_cases_history VALUES (?, ?, ?)", [
        ("I-200-8", "CERTIFIED", "2019-09-30"),  # also in the newer file: counted once, from the newer file
        ("I-200-9", "CERTIFIED", "2019-09-12"), ("I-200-10", "DENIED", "2019-09-13"),
    ])
    lca.commit()
    lca.close()
    for f in ("main.db", "search.db"):
        sqlite3.connect(d / f).close()
    db = LocalDatabase(d / "main.db", d / "lca.db", d / "search.db")
    doc = with_through(months_doc(read_rows(db), datetime.date(2026, 12, 2)), db)
    by = {m[0]: m[1:] for m in doc["months"]}
    check("the key the page reads", KEY == "lca_decided_months", KEY)
    check("certified, denied and withdrawn a month; a certification later withdrawn counts as withdrawn (the files' rule)",
          by.get("2026-09") == [1, 1, 1], by.get("2026-09"))
    check("a withdrawal before any decision is withdrawn", by.get("2026-08") == [1, 0, 1], by.get("2026-08"))
    check("a case in both files counts once, from the newer", by.get("2019-10") == [1, 0, 0] and by.get("2019-09") == [1, 1, 0],
          (by.get("2019-10"), by.get("2019-09")))
    # Six dated in the newer file with one of the three statuses, two in the older that the newer doesn't hold.
    check("no undated case, no status outside the three", sum(sum(v) for v in by.values()) == 8, by)
    check("in month order, through the newest decision's month, read today",
          [m[0] for m in doc["months"]] == sorted(by) and doc["through"] == "2026-09-11" and doc["asOf"] == "2026-12-02",
          (doc["through"], doc["asOf"]))
    check("nothing read, nothing written", months_doc([], datetime.date(2026, 12, 2))["months"] == [])
    db.close()

print(f"\n{len(fails)} failure(s)")
sys.exit(1 if fails else 0)

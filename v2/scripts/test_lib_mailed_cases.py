#!/usr/bin/env python3
"""An application mailed in October 2025 is told from one filed online, the same way in Python and in SQL.

Run: python3 scripts/test_lib_mailed_cases.py
"""
from __future__ import annotations

import pathlib
import sqlite3
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_mailed_cases import MAILED_SQL, is_mailed  # noqa: E402

# (received, job order start, mailed?)
CASES = [
    ("2026-05-04", "2025-07-01", True),    # typed in seven months later
    ("2026-01-20", "2025-07-20", True),    # 184 days
    ("2026-01-20", "2025-07-24", False),   # 180 days: the last a filer may use
    ("2025-12-06", "2025-06-09", False),   # 180 days, the day after the extension
    ("2025-12-05", "2025-05-06", False),   # 213 days, the extension's last
    ("2025-12-05", "2025-05-05", True),    # 214 days
    ("2025-11-02", "2025-04-05", False),   # still in the mailing window: nothing typed in yet
    ("2026-05-04", "2025-10-04", False),   # recruitment that began in the closure
    ("2026-05-04", "2025-03-31", False),   # too old even for October 1
    ("2024-08-01", "2023-12-01", False),   # another year's late filing isn't this
    ("2026-05-04", None, False),
    ("2026-05-04", "", False),
    (None, "2025-07-01", False),
]


def main() -> int:
    fails = [f"is_mailed({r}, {j}) isn't {want}" for r, j, want in CASES if is_mailed(r, j) is not want]
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE perm_cases (received_date TEXT, job_order_start TEXT, want INTEGER)")
    db.executemany("INSERT INTO perm_cases VALUES (?, ?, ?)", CASES)
    wrong = db.execute(f"SELECT received_date, job_order_start FROM perm_cases WHERE coalesce({MAILED_SQL}, 0) <> want").fetchall()
    fails += [f"the SQL disagrees on {w}" for w in wrong]
    for f in fails:
        print("  FAIL", f)
    print(f"{len(CASES) * 2 - len(fails)} of {len(CASES) * 2} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    raise SystemExit(main())

"""The counting behind perm_employer_months, on a real schema in a scratch file."""

import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import lib_employer_months as m  # noqa: E402

fails = 0


def check(name: str, ok: bool) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        fails += 1


SRC = "dol"
SEP, OCT = 1788278400000, 1790870400000  # Sep 1 and Oct 1 2026, midday Eastern

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, employer_slug TEXT, decision_date TEXT, received_date TEXT);
CREATE INDEX idx_pc_emp_dec_recv ON perm_cases(employer_slug, decision_date, received_date, case_number);
CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, employer_slug TEXT, filing_date TEXT);
CREATE INDEX perm_live_recent_emp_case ON perm_live_recent (employer_slug, filing_date, case_number);
INSERT INTO perm_cases VALUES ('A', 'acme', '2026-11-01', '2026-09-02');
INSERT INTO perm_live_recent VALUES ('A', 'acme', '2026-09-02'), ('B', 'acme', '2026-09-03');
""")
filed = [r for live, col in ((False, "employer_slug"), (True, "l.employer_slug"))
         for r in db.execute(m.filed_sql(f"{col} >= ?", live=live), ["", "2026-09-01"])]
events = [(SEP, "B", "ANALYST REVIEW", "CERTIFIED", 1, SRC, "2025-09-01", "acme"),
          (OCT, "C", "ANALYST REVIEW", "DENIED", 1, SRC, "2025-08-01", "old-acme")]
rows = m.build_rows(filed, events, {"old-acme": "acme"}, SRC, OCT + 1000, SEP - 1000)
check("a case in both sources counts once", dict(rows["acme"]["filed"]) == {"2026-09": 2})
check("an old slug folds into its page", list(rows) == ["acme"])
check("days by month", {k: dict(v) for k, v in rows["acme"]["waits"].items()} == {"2026-09": {"365": 1}, "2026-10": {"426": 1}})
check("a month with no filing has no key", "2026-10" not in rows["acme"]["filed"])

want = {s: m.as_text(r) for s, r in rows.items()}
check("a new row is written", [r[0] for r in m.changes(want, {})[0]] == ["acme"])
check("a rerun writes nothing", m.changes(want, dict(want)) == ([], []))
check("an empty build touches nothing", m.changes({}, want) == ([], []))
check("a slug with nothing left goes", m.changes(want, {**want, "gone": want["acme"]}) == ([], ["gone"]))

import build_entity_detail as b  # noqa: E402

decided = [("2025-09-01", SEP, "acme", "Acme")] * 20 + [("2025-08-01", OCT, None, "")]
got = b.wait_months(decided, "2026-11")
check("days by decision month", got["days"] == {"2026-09": {"365": 20}, "2026-10": {"426": 1}})
check("a month with no decision has no key", "2026-11" not in got["days"] and "2026-11" not in got["spans"])
check("lists for a month, the last 3 and all", sorted(got["spans"]) == ["2026-09", "3", "all"])
check("nothing decided, nothing stored", b.wait_months([], "2026-11") is None)

sys.exit(1 if fails else 0)

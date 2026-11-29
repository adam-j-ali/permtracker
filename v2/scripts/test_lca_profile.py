"""The precomputed LCA profiles (build_lca_profile.py), run for real on two in-memory databases routed as production's are.

    python3 scripts/test_lca_profile.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_lca_profile as lp  # noqa: E402
import ingest_flag_disclosure as fd  # noqa: E402
from lib_sqlite_shim import SplitSqlite  # noqa: E402

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f": got {got!r}, want {want!r}"))
    if not ok:
        FAILURES.append(name)


ROWS = [
    # case, status, received, decided, fy, slug, visa, workers, level, dependent, violator
    ("I-200-21001-1", "CERTIFIED", "2021-01-01", "2021-01-05", 2021, "acme", "H-1B", 3, "I", 0, 0),
    ("I-200-22001-2", "CERTIFIED", "2022-01-01", "2022-01-05", 2022, "acme", "H-1B", 2, None, 1, 0),
    ("I-200-22001-3", "DENIED", "2022-02-01", "2022-02-05", 2022, "acme", "E-3 Australian", 1, "II", None, None),
    ("I-200-23001-4", "CERTIFIED", None, "2023-03-05", 2023, "acme-inc", "H-1B1 Chile", None, None, None, None),
    ("I-200-23001-5", "CERTIFIED", "2023-01-01", "2023-01-05", 2023, "", "H-1B", 1, "I", 0, 0),
]


def seed(db: SplitSqlite) -> None:
    db.script(fd.table_ddl("lca_cases"))
    db.script(fd.index_ddl("lca_cases"))
    for case, status, rec, dec, fy, slug, visa, workers, level, dep, wil in ROWS:
        db.execute("INSERT INTO lca_cases (case_number, case_status, received_date, decision_date, fiscal_year, "
                   "employer_slug, visa_class, workers, wage_level, h1b_dependent, willful_violator, source_file) "
                   "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", [case, status, rec, dec, fy, slug, visa, workers, level, dep,
                                                        wil, "x.xlsx"])


def live(db: SplitSqlite, slug: str) -> dict:
    """What the page's live read adds up for one spelling, from the same column list."""
    pairs = lp.counted(True)
    res = db.lca.conn.execute(f"SELECT {', '.join(f'{e} AS {a}' for a, e in pairs)} FROM lca_cases "
                              "WHERE employer_slug = ?", [slug]).fetchone()
    return dict(zip([a for a, _ in pairs], res))


def stored(db: SplitSqlite, slug: str) -> dict:
    cur = db.lca.conn.execute(f"SELECT * FROM {lp.TABLE} WHERE employer_slug = ?", [slug])
    names = [d[0] for d in cur.description]
    row = cur.fetchone()
    return dict(zip(names, row)) if row else {}


def main() -> int:
    print("precomputed LCA profiles")
    db = SplitSqlite()
    seed(db)
    total = lp.build(db)
    check("one row per spelling, the blank spelling left out", total, 2)
    check("the table lives in the LCA database, beside what it's built from",
          bool(db.lca.conn.execute(f"SELECT name FROM sqlite_master WHERE name = '{lp.TABLE}'").fetchall()), True)
    for slug in ("acme", "acme-inc"):
        want, got = live(db, slug), stored(db, slug)
        check(f"{slug}: every column equals the live read's", {a: got.get(a) for a in want}, want)
    acme = stored(db, "acme")
    check("the newest LCA carrying a declaration, its day and its flags",
          (acme["newest_filed"], acme["newest_dependent"], acme["newest_violator"]), ("2022-01-01", 1, 0))
    check("a spelling with no declaration has no newest one", stored(db, "acme-inc")["newest_filed"], None)
    before = stored(db, "acme")
    lp.build(db)
    check("a rerun writes the same rows, never doubles them",
          (db.lca.conn.execute(f"SELECT COUNT(*) FROM {lp.TABLE}").fetchone()[0], stored(db, "acme")), (2, before))
    db.execute("UPDATE lca_cases SET employer_slug = 'acme' WHERE case_number = 'I-200-23001-4'")
    lp.build(db)
    check("a spelling no longer held is removed, and its LCAs counted where they went",
          (stored(db, "acme-inc"), stored(db, "acme")["filings"]), ({}, 4))
    plan = " ".join(str(r) for r in db.lca.conn.execute(
        "EXPLAIN QUERY PLAN SELECT employer_slug, COUNT(*) FROM lca_cases INDEXED BY lca_cases_emp "
        "WHERE employer_slug >= ? AND employer_slug < ? GROUP BY employer_slug", ["a", "b"]).fetchall())
    check("each window is a search on the employer index, never a scan of the table", "SEARCH" in plan, True)
    print("\nALL PASS" if not FAILURES else f"\n{len(FAILURES)} FAILURE(S)")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())

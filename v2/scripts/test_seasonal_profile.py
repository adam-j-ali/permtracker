"""The precomputed seasonal profiles (build_seasonal_profile.py), run for real on in-memory databases routed as production's are.

    python3 scripts/test_seasonal_profile.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_seasonal_profile as sp  # noqa: E402
import ingest_flag_disclosure as fd  # noqa: E402
from lib_sqlite_shim import SplitSqlite  # noqa: E402

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f": got {got!r}, want {want!r}"))
    if not ok:
        FAILURES.append(name)


ROWS = [
    # case, status, slug, wage, unit, workers certified
    ("H-300-21001-1", "Determination Issued - Certification", "acme-farms", 16.08, "HOUR", 40),
    ("H-300-21001-2", "Determination Issued - Certification", "acme-farms", 16.08, "HOUR", 12),
    ("H-300-22001-3", "Determination Issued - Certification", "acme-farms", 15.0, "HOURLY", 8),
    ("H-300-22001-4", "Determination Issued - Withdrawn", "acme-farms", 2800.0, "MONTH", None),
    ("H-300-22001-5", "Determination Issued - Denied", "acme-farms", 3.1, "HOUR", None),
    ("H-400-23001-6", "Determination Issued - Certification", "acme-farms-llc", 17.2, "HOUR", 5),
    ("H-400-23001-7", "Determination Issued - Certification", "acme-farms-llc", 250.0, "HOUR", 2),
    ("H-400-23001-8", "Determination Issued - Withdrawn", "acme-farms-llc", None, None, None),
    ("H-300-23001-9", "Determination Issued - Certification", "", 14.0, "HOUR", 1),
]


def seed(db: SplitSqlite) -> None:
    db.script(fd.table_ddl("seasonal_cases"))
    db.script(fd.index_ddl("seasonal_cases"))
    for case, status, slug, wage, unit, certified in ROWS:
        db.execute("INSERT INTO seasonal_cases (case_number, case_status, received_date, employer_slug, wage, wage_unit, "
                   "workers_certified, source_file) VALUES (?,?,?,?,?,?,?,?)",
                   [case, status, "2023-01-01", slug, wage, unit, certified, "x.xlsx"])


def live(db: SplitSqlite, slug: str) -> dict:
    """What the page's live read adds up for one spelling, from the same column list."""
    pairs = sp.counted()
    res = db.main.conn.execute(f"SELECT {', '.join(f'{e} AS {a}' for a, e in pairs)} FROM seasonal_cases "
                               "WHERE employer_slug = ?", [slug]).fetchone()
    return dict(zip([a for a, _ in pairs], res))


def live_median(db: SplitSqlite, slugs: list[str]) -> float | None:
    """The page's live median: the middle hourly wage by OFFSET, over every spelling at once."""
    marks = ",".join("?" * len(slugs))
    n = db.main.conn.execute(f"SELECT COUNT(*) FROM seasonal_cases WHERE employer_slug IN ({marks}) AND {sp.hourly_sql()}",
                             slugs).fetchone()[0]
    if not n:
        return None
    return db.main.conn.execute(f"SELECT wage FROM seasonal_cases WHERE employer_slug IN ({marks}) AND {sp.hourly_sql()} "
                                "ORDER BY wage LIMIT 1 OFFSET ?", [*slugs, max(0, (n - 1) // 2)]).fetchone()[0]


def stored(db: SplitSqlite, slug: str) -> dict:
    cur = db.main.conn.execute(f"SELECT * FROM {sp.TABLE} WHERE employer_slug = ?", [slug])
    names = [d[0] for d in cur.description]
    row = cur.fetchone()
    return dict(zip(names, row)) if row else {}


def merged_median(rows: list[dict]) -> float | None:
    """The median from the stored wage counts, merged across spellings: the walk the page makes (seasonalProfile.ts)."""
    counts: dict[float, int] = {}
    for r in rows:
        for wage, n in json.loads(r["wages"]):
            counts[wage] = counts.get(wage, 0) + n
    total = sum(counts.values())
    if not total:
        return None
    offset, seen = max(0, (total - 1) // 2), 0
    for wage in sorted(counts):
        seen += counts[wage]
        if seen > offset:
            return wage
    return None


def main() -> int:
    print("precomputed seasonal profiles")
    db = SplitSqlite()
    seed(db)
    total, _ = sp.build(db)
    check("one row per spelling, the blank spelling left out", total, 2)
    check("the table lives in the main database, beside what it's built from",
          bool(db.main.conn.execute(f"SELECT name FROM sqlite_master WHERE name = '{sp.TABLE}'").fetchall()), True)
    for slug in ("acme-farms", "acme-farms-llc"):
        want, got = live(db, slug), stored(db, slug)
        check(f"{slug}: every count equals the live read's", {a: got.get(a) for a in want}, want)
        pairs = json.loads(got["wages"])
        check(f"{slug}: the wage counts add up to the hourly wages counted", sum(n for _, n in pairs), got["wage_n"])
        check(f"{slug}: the wages ascend", [w for w, _ in pairs], sorted(w for w, _ in pairs))
    check("only hourly wages from 5 to 200 are counted, each with its applications",
          json.loads(stored(db, "acme-farms")["wages"]), [[15.0, 1], [16.08, 2]])
    check("a spelling whose workers were never certified sums them as the live read does",
          stored(db, "acme-farms-llc")["certified"], 7)
    for slugs in (["acme-farms"], ["acme-farms-llc"], ["acme-farms", "acme-farms-llc"]):
        check(f"the median from the stored counts equals the live OFFSET median: {'+'.join(slugs)}",
              merged_median([stored(db, s) for s in slugs]), live_median(db, slugs))
    before = stored(db, "acme-farms")
    check("a rerun writes nothing", sp.build(db)[1], 0)
    check("a rerun leaves the same rows, never doubles them",
          (db.main.conn.execute(f"SELECT COUNT(*) FROM {sp.TABLE}").fetchone()[0], stored(db, "acme-farms")), (2, before))
    db.execute("UPDATE seasonal_cases SET employer_slug = 'acme-farms' WHERE employer_slug = 'acme-farms-llc'")
    sp.build(db)
    check("a spelling no longer held is removed, and its applications counted where they went",
          (stored(db, "acme-farms-llc"), stored(db, "acme-farms")["applications"]), ({}, 8))
    check("the moved wages join the spelling's counts in order",
          json.loads(stored(db, "acme-farms")["wages"]), [[15.0, 1], [16.08, 2], [17.2, 1]])
    plan = " ".join(str(r) for r in db.main.conn.execute(
        "EXPLAIN QUERY PLAN SELECT employer_slug, COUNT(*) FROM seasonal_cases INDEXED BY seasonal_cases_emp "
        "WHERE employer_slug >= ? AND employer_slug < ? GROUP BY employer_slug", ["a", "b"]).fetchall())
    check("each window is a search on the employer index, never a scan of the table", "SEARCH" in plan, True)
    check("the page's check that the table is current reads the index alone", "COVERING INDEX" in plan, True)
    empty = SplitSqlite()
    empty.script(fd.table_ddl("seasonal_cases"))
    empty.script(fd.index_ddl("seasonal_cases"))
    check("an empty seasonal table fails the run, never leaves an empty profile as success", sp.run(empty), 1)
    print("\nALL PASS" if not FAILURES else f"\n{len(FAILURES)} FAILURE(S)")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())

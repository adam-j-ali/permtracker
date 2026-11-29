"""Each employer spelling's H-2A, H-2B and CW-1 counts and hourly wages, added up once after each seasonal load.

    python3 scripts/build_seasonal_profile.py

The employer page's seasonal line (applications, the workers DOL certified, and the median hourly wage offered) was
added up over every one of an employer's `seasonal_cases` rows at each render, then the median read by OFFSET, which
sorts those rows again: 1.3 to 1.7 s for the big H-2A employers (Nov 29 2026). This writes `seasonal_cases_profile`,
one row per spelling (employer_slug): the counts, and every hourly wage the spelling offered with how many
applications offered it. A page sums its own spellings and walks the merged wage counts to the same middle wage the
OFFSET read finds (src/lib/db/seasonalProfile.ts). A median can't be added up across spellings, but counts per wage
can, and they're small: hourly wages repeat (a state's adverse effect rate, a year at a time), so the biggest spelling
holds a few distinct wages for hundreds of applications.

The columns and the hourly condition are one list, scripts/data/seasonal_profile_columns.json, which the page's live
read is held equal to by its test. `seasonal_cases` is read a slug window at a time on its employer index
(SLUG_WINDOWS), compared with what the table holds, and only changed rows are written (lib_profile_table.py).

Run by the FLAG disclosure workflow after every H-2A, H-2B and CW-1 load. Before its first build, and for any
spelling whose count the table doesn't match, the page adds the rows up live.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lib_db import SLUG_WINDOWS, Database, record_run, rows_of, slug_window  # noqa: E402
from lib_profile_table import changed_writes, norm  # noqa: E402

SCRIPT = "build_seasonal_profile.py"
TABLE = "seasonal_cases_profile"
COLUMNS = json.loads((HERE / "data" / "seasonal_profile_columns.json").read_text())
WAGES = "wages"


def hourly_sql() -> str:
    """The wages the median reads, as the page's live read writes them."""
    h = COLUMNS["hourly"]
    units = ", ".join(f"'{u}'" for u in h["units"])
    return f"wage_unit IN ({units}) AND wage BETWEEN {h['min']} AND {h['max']}"


def counted() -> list[tuple[str, str]]:
    """The (alias, expression) pairs a run adds up per spelling."""
    return [(a, e.replace("{hourly}", hourly_sql())) for a, e in COLUMNS["counts"]]


def all_aliases() -> list[str]:
    return [a for a, _ in COLUMNS["counts"]] + [WAGES]


def ddl() -> list[str]:
    cols = ",\n        ".join(f"{a} {'TEXT' if a == WAGES else 'INTEGER'}" for a in all_aliases())
    return [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        employer_slug TEXT PRIMARY KEY,
        {cols})"""]


def window_profiles(db, lo: str, hi: str | None) -> dict[str, tuple]:
    """One slug window's rows, keyed by spelling, in all_aliases() order; `wages` is JSON [[wage, applications], ...]."""
    where, args = slug_window("employer_slug", lo, hi)
    pairs = counted()
    names = [a for a, _ in pairs]
    out: dict[str, dict] = {}
    sql = (f"SELECT employer_slug, {', '.join(f'{e} AS {a}' for a, e in pairs)} "
           f"FROM seasonal_cases INDEXED BY seasonal_cases_emp WHERE {where} AND employer_slug <> '' "
           "GROUP BY employer_slug")
    for r in rows_of(db.execute(sql, args)):
        out[str(r[0])] = dict(zip(names, (norm(v) for v in r[1:])))
    wages: dict[str, list[list]] = {}
    sql = ("SELECT employer_slug, wage, COUNT(*) FROM seasonal_cases INDEXED BY seasonal_cases_emp "
           f"WHERE {where} AND employer_slug <> '' AND {hourly_sql()} GROUP BY employer_slug, wage")
    for slug, wage, n in rows_of(db.execute(sql, args)):
        wages.setdefault(str(slug), []).append([float(wage), int(n)])
    for slug, row in out.items():
        # Ascending, so the stored text is the same every run and the page walks it in order.
        row[WAGES] = json.dumps(sorted(wages.get(slug, [])), separators=(",", ":"))
    return {slug: tuple(row.get(a) for a in all_aliases()) for slug, row in out.items()}


def held_profiles(db, lo: str, hi: str | None) -> dict[str, tuple]:
    where, args = slug_window("employer_slug", lo, hi)
    rows = rows_of(db.execute(f"SELECT employer_slug, {', '.join(all_aliases())} FROM {TABLE} WHERE {where}", args))
    return {str(r[0]): tuple(norm(v) for v in r[1:]) for r in rows}


def build(db) -> tuple[int, int]:
    """Every slug window; the spellings the table holds after, and the write requests it took."""
    db.script(ddl())
    total = sent = 0
    for lo, hi in SLUG_WINDOWS:
        t = time.time()
        want = window_profiles(db, lo, hi)
        requests = changed_writes(TABLE, "employer_slug", all_aliases(), want, held_profiles(db, lo, hi))
        for request in requests:
            db.pipeline([*request, {"type": "close"}])
        total += len(want)
        sent += len(requests)
        if want or requests:
            print(f"  {lo}..{hi or 'end'}: {len(want):,} spellings, {len(requests)} write(s) ({time.time() - t:.1f}s)",
                  flush=True)
    return total, sent


def run(db) -> int:
    started = time.time()
    try:
        total, sent = build(db)
    except BaseException as exc:  # noqa: BLE001 - the run row must name the failure
        record_run(db, SCRIPT, status="failed", rows_written=0, note=str(exc)[:200], started_at=started)
        raise
    if not total:
        record_run(db, SCRIPT, status="failed", rows_written=0, note="seasonal_cases holds no employer",
                   started_at=started)
        print("FATAL: seasonal_cases holds no employer")
        return 1
    record_run(db, SCRIPT, status="ok", rows_written=total, note=f"{total:,} employer spellings, {sent} write(s)",
               started_at=started)
    print(f"done: {total:,} spellings, {sent} write(s)")
    return 0


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__.splitlines()[0]).parse_args(argv)
    return run(Database())


if __name__ == "__main__":
    sys.exit(main())

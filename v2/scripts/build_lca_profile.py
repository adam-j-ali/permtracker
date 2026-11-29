"""Each employer spelling's LCA profile, added up once after each LCA load, for the employer pages' LCA panel.

    python3 scripts/build_lca_profile.py

The panel's counts (filings, the first fiscal year, positions, wage levels, the H-1B dependent and willful violator
declarations, the visa classes) were added up over every one of an employer's LCAs at each render: 95,349 rows and
10.4 s for Amazon on the live file (Nov 29 2026). Two such reads at once held both of the web copy's LCA readers,
and every other LCA read on the pages queued behind them past its 20 s deadline. This writes `lca_cases_profile`
in the LCA database, one row per spelling (employer_slug) with the same columns, plus the newest LCA that carries a
declaration; a page sums its own spellings (src/lib/db/lcaProfile.ts) and reads the table when it exists.

The columns are one list, scripts/data/lca_profile_columns.json, which the page's live read is held equal to by its
test. `lca_cases` is read a slug window at a time on its employer index (SLUG_WINDOWS), compared with what the table
holds, and only changed rows are written, 200 to a write, then spellings no longer held are removed: a run that stops
part way leaves the old rows, never an empty table. A rerun writes nothing.

Run by the FLAG disclosure workflow after every LCA load, after build_lca_years.py.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lib_db import SLUG_WINDOWS, Database, record_run, rows_of, slug_window, stmt  # noqa: E402

SCRIPT = "build_lca_profile.py"
TABLE = "lca_cases_profile"
COLUMNS = json.loads((HERE / "data" / "lca_profile_columns.json").read_text())
DETAIL_SENTINEL = "workers"
NEWEST = ["newest_filed", "newest_dependent", "newest_violator"]
BATCH = 200


def counted(has_detail: bool) -> list[list[str]]:
    """The (alias, expression) pairs a run adds up: the detail columns only once the table holds them."""
    return COLUMNS["base"] + (COLUMNS["detail"] if has_detail else []) + COLUMNS["visa"]


def all_aliases() -> list[str]:
    return [a for a, _ in COLUMNS["base"] + COLUMNS["detail"] + COLUMNS["visa"]] + NEWEST


def ddl() -> list[str]:
    cols = ",\n        ".join(f"{a} {'TEXT' if a == 'newest_filed' else 'INTEGER'}" for a in all_aliases())
    return [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        employer_slug TEXT PRIMARY KEY,
        {cols})"""]


def has_detail_columns(db) -> bool:
    return any(str(r[1]) == DETAIL_SENTINEL for r in rows_of(db.execute("PRAGMA table_info(lca_cases)")))


def _value(v):
    """libSQL may hand integers back as text: one normaliser for both sides of the comparison."""
    if v is None or v == "":
        return None
    try:
        return int(v)
    except (TypeError, ValueError):
        return str(v)


def window_profiles(db, lo: str, hi: str | None, has_detail: bool) -> dict[str, tuple]:
    """One slug window's rows, keyed by spelling, in all_aliases() order (an uncounted column is None)."""
    where, args = slug_window("employer_slug", lo, hi)
    pairs = counted(has_detail)
    sql = (f"SELECT employer_slug, {', '.join(f'{e} AS {a}' for a, e in pairs)} "
           f"FROM lca_cases INDEXED BY lca_cases_emp WHERE {where} AND employer_slug <> '' GROUP BY employer_slug")
    names = [a for a, _ in pairs]
    out: dict[str, dict] = {}
    for r in rows_of(db.execute(sql, args)):
        out[str(r[0])] = dict(zip(names, (_value(v) for v in r[1:])))
    if has_detail:
        # The newest LCA carrying either declaration, per spelling: SQLite takes the bare columns from the row MAX()
        # picked, the same row the live read's ORDER BY filed DESC LIMIT 1 finds.
        newest = (
            "SELECT employer_slug, MAX(COALESCE(received_date, decision_date)), h1b_dependent, willful_violator "
            f"FROM lca_cases INDEXED BY lca_cases_emp WHERE {where} AND employer_slug <> '' "
            "AND (h1b_dependent IS NOT NULL OR willful_violator IS NOT NULL) GROUP BY employer_slug")
        for r in rows_of(db.execute(newest, args)):
            row = out.setdefault(str(r[0]), {})
            row.update(newest_filed=_value(r[1]), newest_dependent=_value(r[2]), newest_violator=_value(r[3]))
    return {slug: tuple(row.get(a) for a in all_aliases()) for slug, row in out.items()}


def held_profiles(db, lo: str, hi: str | None) -> dict[str, tuple]:
    where, args = slug_window("employer_slug", lo, hi)
    rows = rows_of(db.execute(f"SELECT employer_slug, {', '.join(all_aliases())} FROM {TABLE} WHERE {where}", args))
    return {str(r[0]): tuple(_value(v) for v in r[1:]) for r in rows}


def writes(want: dict, held: dict) -> list[list[dict]]:
    """Changed rows upserted 200 to a statement, then spellings no longer held removed, 200 at a time."""
    aliases = all_aliases()
    changed = [(slug, *vals) for slug, vals in sorted(want.items()) if held.get(slug) != vals]
    gone = sorted(set(held) - set(want))
    out: list[list[dict]] = []
    marks = "(" + ",".join("?" * (len(aliases) + 1)) + ")"
    updates = ", ".join(f"{a} = excluded.{a}" for a in aliases)
    for i in range(0, len(changed), BATCH):
        part = changed[i:i + BATCH]
        out.append([stmt(
            f"INSERT INTO {TABLE} (employer_slug, {', '.join(aliases)}) VALUES " + ",".join([marks] * len(part))
            + f" ON CONFLICT (employer_slug) DO UPDATE SET {updates}", [v for row in part for v in row])])
    for i in range(0, len(gone), BATCH):
        part = gone[i:i + BATCH]
        out.append([stmt(f"DELETE FROM {TABLE} WHERE employer_slug IN ({','.join('?' * len(part))})", part)])
    return out


def build(db) -> int:
    """Every slug window; the spellings the table holds after."""
    db.script(ddl())
    has_detail = has_detail_columns(db)
    total = 0
    for lo, hi in SLUG_WINDOWS:
        t = time.time()
        want = window_profiles(db, lo, hi, has_detail)
        requests = writes(want, held_profiles(db, lo, hi))
        for request in requests:
            db.pipeline([*request, {"type": "close"}])
        total += len(want)
        print(f"  {lo}..{hi or 'end'}: {len(want):,} spellings, {len(requests)} write(s) ({time.time() - t:.1f}s)",
              flush=True)
    return total


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__.splitlines()[0]).parse_args(argv)
    started = time.time()
    db = Database()
    try:
        total = build(db)
    except BaseException as exc:  # noqa: BLE001 - the run row must name the failure
        record_run(db, SCRIPT, status="failed", rows_written=0, note=str(exc)[:200], started_at=started)
        raise
    if not total:
        record_run(db, SCRIPT, status="failed", rows_written=0, note="lca_cases holds no employer", started_at=started)
        print("FATAL: lca_cases holds no employer")
        return 1
    record_run(db, SCRIPT, status="ok", rows_written=total, note=f"{total:,} employer spellings", started_at=started)
    print(f"done: {total:,} spellings")
    return 0


if __name__ == "__main__":
    sys.exit(main())

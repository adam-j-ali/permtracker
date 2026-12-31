#!/usr/bin/env python3
"""What one employer offers H-1B workers for one job, added up once, for the pages, the API and the assistant.

One row per employer page, job group (the first seven characters of the SOC code) and fiscal year in
`lca_employer_jobs` (main database), with `fy = 0` holding the newest three fiscal years together. Each counts
certified LCAs (one per filing, not per worker position) with a wage that can be pay for its unit, and keeps the
quarter, middle and three-quarter yearly wage. A pair with fewer than MIN_WAGES of them has no row. An employer's
spellings count on its one page (employer_page_map), as everywhere; a withheld employer is masked when read
(convex/lib/withheldNames.ts), never here.

`lca_cases` is read a range of rows at a time, grouped to each distinct wage. Only changed rows are written, and nothing is rebuilt while the last build stands (lib_kept_reads.py):
no LCA file loaded and less than a day old, since the employer map moves daily.

    python3 scripts/build_lca_employer_jobs.py            # rebuild the table
    python3 scripts/build_lca_employer_jobs.py --dry-run  # read and report only
"""
from __future__ import annotations

import argparse
import pathlib
import sys
import time
from collections import Counter, defaultdict
from typing import Iterable, Iterator

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_h1b_ranks import MIN_WAGES, read_pages  # noqa: E402
from build_wage_views import percentiles  # noqa: E402
from lib_db import SLUG_WINDOWS, Database, nothing_read, record_run, rows_of, slug_window  # noqa: E402
from lib_kept_reads import LCA_LOADERS, kept_build, remember_build, rules_of  # noqa: E402
from lib_wage import ANNUAL_WAGE_SQL, FLAG_BAND  # noqa: E402

SCRIPT = "build_lca_employer_jobs.py"
TABLE = "lca_employer_jobs"
RECENT_YEARS = 3
QUARTILES = ((0.25, "p25"), (0.5, "p50"), (0.75, "p75"))
COLS = ["slug", "soc", "fy", "name", "title", "fy_from", "fy_to", "n", "p25", "p50", "p75"]
INTS = {"fy", "fy_from", "fy_to", "n", "p25", "p50", "p75"}
DDL = [
    f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        slug TEXT NOT NULL,
        soc TEXT NOT NULL,
        fy INTEGER NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        fy_from INTEGER NOT NULL,
        fy_to INTEGER NOT NULL,
        n INTEGER NOT NULL,
        p25 INTEGER NOT NULL,
        p50 INTEGER NOT NULL,
        p75 INTEGER NOT NULL,
        PRIMARY KEY (slug, soc, fy)) WITHOUT ROWID""",
    # The job pages read one job's employers, most LCAs first.
    f"CREATE INDEX IF NOT EXISTS {TABLE}_soc ON {TABLE} (soc, fy, n)",
]
WRITE_CHUNK = 300
WRITE_PAUSE_S = 0.4

# A range of rowids at a time, each grouped to the distinct wage, so a reply stays small. About 100,000 rows take 5 s;
# read by employer instead, one employer of 66,789 LCAs took 27 s (Dec 31 2026).
RANGE = 100_000

# The site's own wage rule (`where` in src/lib/db/lcaWages.ts): a wage that can't be pay for its unit is left out.
READ_SQL = (
    f"SELECT employer_slug, substr(soc_code, 1, 7), fiscal_year, ({ANNUAL_WAGE_SQL}) AS yearly, MAX(soc_title), COUNT(*) "
    "FROM lca_cases WHERE rowid > ? AND rowid <= ? AND case_status = 'CERTIFIED' "
    "AND employer_slug <> '' AND soc_code <> '' AND fiscal_year IS NOT NULL "
    f"AND ({ANNUAL_WAGE_SQL}) BETWEEN {FLAG_BAND[0]} AND {FLAG_BAND[1]} "
    "GROUP BY employer_slug, substr(soc_code, 1, 7), fiscal_year, yearly"
)


def log(msg: str) -> None:
    print(msg, flush=True)


def read(db: Database) -> Iterator[list]:
    """(spelling, job group, fiscal year, yearly wage, title, LCAs) for every certified LCA with a usable wage."""
    top = int(rows_of(db.execute("SELECT MAX(rowid) FROM lca_cases"))[0][0] or 0)
    for lo in range(0, top, RANGE):
        yield from rows_of(db.execute(READ_SQL, [lo, lo + RANGE]))


def plan(rows: Iterable[list], page_of: dict[str, str], names: dict[str, str]) -> list[list]:
    """The table's rows. Pure, for the test."""
    wages: dict[tuple[str, str, int], Counter] = defaultdict(Counter)
    titles: dict[str, Counter] = defaultdict(Counter)
    for spelling, soc, fy, yearly, title, n in rows:
        page = page_of.get(str(spelling), str(spelling))
        if title:
            titles[str(soc)][str(title)] += int(n)
        wages[(page, str(soc), int(fy))][float(yearly)] += int(n)
    newest = max((fy for _page, _soc, fy in wages), default=0)
    for (page, soc, year), counts in list(wages.items()):
        if year > newest - RECENT_YEARS:
            wages[(page, soc, 0)].update(counts)
    out: list[list] = []
    for (page, soc, year), counts in sorted(wages.items()):
        total = sum(counts.values())
        if total < MIN_WAGES:
            continue
        got = percentiles(sorted(counts.elements()), QUARTILES)
        first, last = (newest - RECENT_YEARS + 1, newest) if year == 0 else (year, year)
        title = titles[soc].most_common(1)[0][0] if titles[soc] else soc
        out.append([page, soc, year, names.get(page, page), title, first, last, total,
                    int(got["p25"]), int(got["p50"]), int(got["p75"])])
    return out


def norm(row: list) -> tuple:
    return tuple(None if v is None else int(float(v)) if c in INTS else str(v) for c, v in zip(COLS, row))


def write_diff(db: Database, want: list[list]) -> tuple[int, int]:
    """Changed rows written, rows no longer held removed. Compared a slug window at a time, so no reply is large."""
    by_key = {(w[0], w[1], int(w[2])): w for w in want}
    held: dict[tuple, tuple] = {}
    for lo, hi in SLUG_WINDOWS:
        where, args = slug_window("slug", lo, hi)
        for r in rows_of(db.execute(f"SELECT {','.join(COLS)} FROM {TABLE} WHERE {where}", args)):
            n = norm(list(r))
            held[(n[0], n[1], n[2])] = n
    changed = [w for k, w in by_key.items() if held.get(k) != norm(w)]
    gone = [k for k in held if k not in by_key]
    for i in range(0, len(gone), WRITE_CHUNK):
        chunk = gone[i:i + WRITE_CHUNK]
        db.execute(f"DELETE FROM {TABLE} WHERE (slug, soc, fy) IN (VALUES {','.join(['(?,?,?)'] * len(chunk))})",
                   [v for k in chunk for v in k])
        time.sleep(WRITE_PAUSE_S)
    marks = "(" + ",".join("?" * len(COLS)) + ")"
    for i in range(0, len(changed), WRITE_CHUNK):
        chunk = changed[i:i + WRITE_CHUNK]
        db.execute(f"INSERT OR REPLACE INTO {TABLE} ({','.join(COLS)}) VALUES " + ",".join([marks] * len(chunk)),
                   [v for row in chunk for v in row])
        time.sleep(WRITE_PAUSE_S)
    return len(changed), len(gone)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    started = time.time()
    db = Database()
    rules = rules_of(read, plan, write_diff)
    if not args.dry_run and kept_build(db, "lca-employer-jobs", rules, LCA_LOADERS):
        log("no H-1B file has loaded since the last build, so it stands")
        return 0
    page_of, names = read_pages(db)
    rows = plan(read(db), page_of, names)
    log(f"{len(rows):,} rows over {len({r[0] for r in rows}):,} employers and {len({r[1] for r in rows}):,} jobs")
    if args.dry_run:
        return 0
    if nothing_read(db, SCRIPT, len(rows), "no employer and job with enough LCAs", started_at=started):
        return 1
    for ddl in DDL:
        db.execute(ddl)
    changed, gone = write_diff(db, rows)
    got = int(rows_of(db.execute(f"SELECT COUNT(*) FROM {TABLE}"))[0][0] or 0)
    ok = got == len(rows)
    log(f"  {'ok ' if ok else 'MISMATCH'} {TABLE} {got:,} of {len(rows):,} ({changed:,} written, {gone:,} removed)")
    record_run(db, SCRIPT, status="ok" if ok else "failed", rows_written=changed,
               note=f"{len(rows):,} employer and job rows", started_at=started)
    if ok:
        remember_build("lca-employer-jobs", started, rules)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

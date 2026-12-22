#!/usr/bin/env python3
"""Ingest USCIS's H-2A Employer Data Hub: workers approved and denied on the first decision, per employer and fiscal year.

The hub's counts are WORKERS, not petitions (one petition asks for many), so every column, label and sentence built
on them says workers. Read from the same Tableau server as the H-1B hub, by the same requests
(scripts/ingest_uscis_h1b_hub.py): the view's address is the one USCIS's H-2A hub page embeds, which robots.txt
allows. USCIS's H-2B hub page is disallowed there, so there is no H-2B loader.

WHAT IS KEPT. Fiscal year, employer, city, state, industry sector and the twelve approval and denial counts. The
export also carries a tax ID, ZIP code, occupation, wage band, worksite state and consular flag: they're used to check
that every published row carries all twelve measures, then dropped, never stored and never cached.

HOW A LOAD IS GUARDED. The hub prints no total to reconcile against, so each year's approvals are compared with what
was held before (the last load of that year) and with USCIS's archived file of that year (FY2015 to FY2023). A year
more than 2% below the last load, or below the file in the years the two agreed (ARCHIVE_CHECKS), is refused. Every
comparison is printed.

Each year is one export, ten seconds apart. The pivoted rows are kept in a cache folder, so a rerun asks USCIS for
nothing it already has (--refresh asks again).

Usage:
    python3 scripts/ingest_uscis_h2a_hub.py --dry-run          # every year, parse and compare, write nothing
    python3 scripts/ingest_uscis_h2a_hub.py                    # every year not yet held through Q4
    python3 scripts/ingest_uscis_h2a_hub.py --fy 2024          # one fiscal year
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import pathlib
import sys
import tempfile
import time
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_uscis_h1b_hub as hub  # noqa: E402 - the same server, measures and page refresh
import lib_dol_records as dol  # noqa: E402
from lib_db import Database, query_rows, read_doc, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import fetch, log, quarter_end  # noqa: E402
from lib_slugs import slugify  # noqa: E402

SCRIPT = "ingest_uscis_h2a_hub.py"
# For readers (the freshness record's source line).
HUB_PAGE = "https://www.uscis.gov/tools/reports-and-studies/h-2a-employer-data-hub"
SHEET = "https://bigdataanalyticspub-sb.uscis.dhs.gov/views/H2AEmployerDataHub-Final/H2APublic"
FY_FIELD = "Action Fiscal Year"
FIRST_FY = 2015
DATASET = "uscis-h2a-hub"
LOADS_DOC = "uscis_h2a_hub_loads"
TABLE = "uscis_h2a_employers"
STAGE = "uscis_h2a_employers_stage"
PAUSE_S = 10
# A year may come in this far below what it is compared with.
FLOOR = 0.98

# USCIS's archived files' approvals (initial and continuing workers), read Dec 22 2026.
ARCHIVE_APPROVALS = {2015: 154262, 2016: 175171, 2017: 215079, 2018: 279482, 2019: 302422,
                     2020: 308877, 2021: 339314, 2022: 402929, 2023: 209461}
# The years whose archive figure agreed with the hub within 2% that day, so the file checks them. FY2018 and FY2019 run
# 6 to 8% above the hub, and FY2023's file stops early (half the hub's): printed, never a reason to refuse.
ARCHIVE_CHECKS = frozenset({2015, 2016, 2017, 2020, 2021, 2022})

KEPT = ["employer", "naics_sector", "city", "state"]
DROPPED_HEADERS = {"Measure Names", "Measure Values"}
COLUMNS = hub.COUNT_COLUMNS

DDL = [
    f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        fy INTEGER NOT NULL, employer TEXT NOT NULL, employer_slug TEXT,
        naics_sector TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL,
        {", ".join(f"{c} INTEGER NOT NULL" for c in COLUMNS)},
        PRIMARY KEY (fy, employer, naics_sector, city, state))""",
    f"CREATE INDEX IF NOT EXISTS {TABLE}_emp ON {TABLE} (employer_slug, fy)",
]


def parse(text: str, expect_fy: int) -> list[dict]:
    """The long export pivoted to one row per employer, sector, city and state, the finer cells summed.

    Refuses a missing column, another year, an unknown measure, a measure twice for one published row, or a published
    row short of a measure.
    """
    r = csv.reader(io.StringIO(text))
    header = [h.strip() for h in next(r, [])]
    want = {"fy": FY_FIELD, "employer": "Employer (Petitioner) Name", "naics": "Industry", "city": "Petitioner City",
            "state": "Petitioner State", "measure": "Measure Names", "value": "Measure Values"}
    for name in want.values():
        if name not in header:
            raise hub.Refusal(f"the export has no '{name}' column (got {header})")
    col = {k: header.index(v) for k, v in want.items()}
    identity = [i for i, h in enumerate(header) if h not in DROPPED_HEADERS]
    published: dict[tuple, dict[str, int]] = {}
    where: dict[tuple, tuple] = {}
    for line in r:
        if not line or all(c == "" for c in line):
            continue
        fy = line[col["fy"]].strip()
        if fy != str(expect_fy):
            raise hub.Refusal(f"asked for FY{expect_fy}, a row is FY{fy!r}: the year filter didn't apply")
        measure = line[col["measure"]].strip()
        if measure not in hub.MEASURES:
            raise hub.Refusal(f"an unknown measure: {measure!r}")
        key = tuple(line[i] for i in identity)
        row = published.setdefault(key, {})
        name = hub.MEASURES[measure]
        if name in row:
            raise hub.Refusal(f"a published row carries {measure!r} twice")
        row[name] = hub.count(line[col["value"]])
        where[key] = (line[col["employer"]].strip(), hub.naics_sector(line[col["naics"]]),
                      line[col["city"]].strip(), line[col["state"]].strip())
    if not published:
        raise hub.Refusal(f"FY{expect_fy}: the export holds no rows")
    merged: dict[tuple, dict] = {}
    for key, measures in published.items():
        if len(measures) != len(COLUMNS):
            raise hub.Refusal(f"a published row is missing {[c for c in COLUMNS if c not in measures]}")
        kept = where[key]
        row = merged.get(kept)
        if row is None:
            merged[kept] = {"fy": expect_fy, "employer_slug": slugify(kept[0]) or None,
                            **dict(zip(KEPT, kept)), **measures}
        else:
            for c in COLUMNS:
                row[c] += measures[c]
    return list(merged.values())


def approvals(rows: list[dict]) -> int:
    return sum(r[c] for r in rows for c in hub.APPROVAL_COLUMNS)


def compare(fy: int, rows: list[dict], loads: dict) -> list[str]:
    """Why a year may not be written; every comparison is printed."""
    got, problems = approvals(rows), []
    before = loads.get(str(fy), {}).get("approvals")
    for label, held in (("held from the last load", before), ("USCIS's archived file", ARCHIVE_APPROVALS.get(fy))):
        if not held:
            continue
        log(f"    FY{fy}: {got:,} approved against {held:,} ({label}), {got / held - 1:+.2%}")
        if got < FLOOR * held and (label.startswith("held") or fy in ARCHIVE_CHECKS):
            problems.append(f"FY{fy}: {got:,} approved is more than 2% below {held:,} ({label})")
    return problems


def cache_file(cache: pathlib.Path, fy: int) -> pathlib.Path:
    return cache / f"h2a-{fy}.json"


def year_rows(cache: pathlib.Path, fy: int, *, refresh: bool, pause: bool) -> tuple[list[dict], bool]:
    """A year's pivoted rows from the cache, else one export. Says whether it asked USCIS."""
    path = cache_file(cache, fy)
    if not refresh and path.exists():
        return json.loads(path.read_text()), False
    if pause:
        time.sleep(PAUSE_S)
    rows = parse(hub.export(SHEET, FY_FIELD, fy), fy)
    cache.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rows))
    return rows, True


def newest_year(cache: pathlib.Path, *, refresh: bool) -> tuple[int, int]:
    """(the newest fiscal year the hub holds, the quarter it has reached), with that year's rows cached."""
    meta = cache / "h2a-newest.json"
    if not refresh and meta.exists():
        held = json.loads(meta.read_text())
        return held["fy"], held["quarter"]
    page_fy, page_q = hub.reports_quarter(fetch(hub.REPORTS_PAGE).decode("utf-8", errors="replace"))
    time.sleep(PAUSE_S)
    # The unfiltered export is the newest year, and names no other.
    text = hub.export(SHEET)
    fy = int(next(csv.DictReader(io.StringIO(text)))[FY_FIELD])
    quarter = hub.hub_quarter(fy, page_fy, page_q)
    log(f"hub covers FY{FIRST_FY} to FY{fy} Q{quarter} (USCIS's data page is at FY{page_fy} Q{page_q})")
    cache_file(cache, fy).write_text(json.dumps(parse(text, fy)))
    meta.write_text(json.dumps({"fy": fy, "quarter": quarter}))
    return fy, quarter


def store(db: Database, fy: int, rows: list[dict]) -> int:
    """Stage the year, count it back, then swap it in under one transaction."""
    for ddl in DDL:
        db.execute(ddl)
    db.execute(f"DROP TABLE IF EXISTS {STAGE}")
    db.execute(DDL[0].replace(f"IF NOT EXISTS {TABLE}", STAGE))
    cols = ["fy", "employer", "employer_slug", *KEPT[1:], *COLUMNS]
    holes = "(" + ",".join("?" * len(cols)) + ")"
    for i in range(0, len(rows), 200):
        chunk = rows[i:i + 200]
        db.execute(f"INSERT INTO {STAGE} ({', '.join(cols)}) VALUES " + ",".join([holes] * len(chunk)),
                   [r[c] for r in chunk for c in cols])
    staged = int(db.scalar(f"SELECT count(*) FROM {STAGE}") or 0)
    if staged != len(rows):
        raise hub.Refusal(f"parsed {len(rows):,} rows for FY{fy} but staged {staged:,}")
    db.script(["BEGIN", f"DELETE FROM {TABLE} WHERE fy = {int(fy)}", f"INSERT INTO {TABLE} SELECT * FROM {STAGE}", "COMMIT"])
    db.execute(f"DROP TABLE IF EXISTS {STAGE}")
    held = int(db.scalar(f"SELECT count(*) FROM {TABLE} WHERE fy = ?", [int(fy)]) or 0)
    if held != len(rows):
        raise hub.Refusal(f"FY{fy}: {held:,} rows held after the swap, {len(rows):,} parsed")
    return held


def held_by_slug(db: Database, fy: int) -> dict[str, tuple[int, ...]]:
    if not query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [TABLE]):
        return {}
    sums = ", ".join(f"SUM({c})" for c in COLUMNS)
    return {str(r[0] or ""): tuple(int(x or 0) for x in r[1:])
            for r in query_rows(db, f"SELECT employer_slug, {sums} FROM {TABLE} WHERE fy = ? GROUP BY employer_slug", [int(fy)])}


def load_year(db: Database | None, fy: int, rows: list[dict], loads: dict, quarter: int, *, moved: Counter) -> int:
    denied = sum(r[c] for r in rows for c in COLUMNS if c.endswith("_den"))
    log(f"  FY{fy}{f' so far (through Q{quarter})' if quarter < 4 else ''}: {len(rows):,} rows, "
        f"{approvals(rows):,} workers approved, {denied:,} denied")
    problems = compare(fy, rows, loads)
    if problems:
        raise hub.Refusal("; ".join(problems))
    if db is None:
        return 0
    before = held_by_slug(db, fy)
    n = store(db, fy, rows)
    moved.update(hub.moved_slugs(before, hub.slug_totals(rows)))
    loads[str(fy)] = {"rows": len(rows), "approvals": approvals(rows), "quarter": quarter}
    write_doc(db, LOADS_DOC, json.dumps(loads, sort_keys=True))
    return n


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fy", type=int, help="load this fiscal year only")
    ap.add_argument("--dry-run", action="store_true", help="parse and compare, write nothing")
    ap.add_argument("--refresh", action="store_true", help="ask USCIS again for a cached year")
    ap.add_argument("--cache", type=pathlib.Path, default=pathlib.Path(tempfile.gettempdir()) / "uscis-h2a-hub")
    args = ap.parse_args(argv)
    started = int(time.time() * 1000)

    args.cache.mkdir(parents=True, exist_ok=True)
    last_fy, last_q = newest_year(args.cache, refresh=args.refresh)
    db = None if args.dry_run else Database()
    loads = (read_doc(db, LOADS_DOC) or {}) if db else {}
    wanted = hub.years_to_load(FIRST_FY, last_fy, last_q, loads, fy=args.fy, every=True)
    written, loaded, moved = 0, [], Counter()
    asked, refused = True, []
    for fy in wanted:
        try:
            rows, fetched = year_rows(args.cache, fy, refresh=args.refresh and fy != last_fy, pause=asked)
            asked = asked or fetched
            written += load_year(db, fy, rows, loads, last_q if fy == last_fy else 4, moved=moved)
            loaded.append(fy)
        except hub.Refusal as e:
            log(f"REFUSED: {e}")
            refused.append(str(e))
    if refused and db:
        record_run(db, SCRIPT, status="failed", rows_written=written, note="; ".join(refused)[:300], started_at=started)

    if db and loaded and not refused:
        stamp_freshness(db, DATASET, as_of=quarter_end(last_fy, last_q), source=HUB_PAGE, cadence="Quarterly",
                        note=f"FY{FIRST_FY} to FY{last_fy} Q{last_q}; loaded FY{', FY'.join(map(str, loaded))}", max_age_days=200)
        pages = hub.pages_of(db, moved)
        refreshed = dol.refresh_pages(pages, "h2a-hub")
        record_run(db, SCRIPT, status="partial" if dol.refresh_refused(refreshed) else "ok", rows_written=written,
                   note=f"loaded FY{', FY'.join(map(str, loaded))} (hub through FY{last_fy} Q{last_q}); {len(pages):,} employer pages moved, {refreshed}",
                   started_at=started)
    if db and not loaded and not refused:
        record_run(db, SCRIPT, status="ok", rows_written=0, note=f"every year held through FY{last_fy} Q{last_q}", started_at=started)
    log(f"done: {written:,} rows written for {loaded}" + (f"; {len(refused)} years refused" if refused else ""))
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main())

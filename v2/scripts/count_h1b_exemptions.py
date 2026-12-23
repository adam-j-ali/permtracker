#!/usr/bin/env python3
"""How many H-1B-dependent employers' LCAs claim the exemption, and on what: perm_docs['h1b_exemptions'].

WHAT IT IS. An employer with a large share of H-1B workers is "H-1B-dependent" and owes extra promises about
displacing and recruiting U.S. workers, unless the LCA covers only exempt workers: paid $60,000 a year or more, or
holding a related master's degree or higher. The LCA says so in two answers that no table here keeps, SUPPORT_H1B
(does it cover only exempt workers) and STATUTORY_BASIS (wage, degree or both). This reads a fiscal year's quarterly
files once and keeps counts by yearly pay: no row, case number or employer is stored, and `lca_cases` isn't written.

THE RULES.
- Counted: certified H-1B LCAs whose H-1B_DEPENDENT answer is yes. An LCA in two files counts as its newest file has it.
- Pay is the offered wage a year, by the one rule the site compares wages with (lib_wage.comparable_wage). A wage that
  can't be a year's pay for its unit is counted under no band and told apart ("no_pay").
- An LCA's pay is the bottom of its offered range, so one under $60,000 that names the wage basis isn't a finding
  about the employer. `under_60k_on_wage` keeps their number, and how many are part time.

THE CHECKS, or nothing is written:
- every quarter from the first to the newest is there, each with both columns;
- every answer is one this script knows (an answer's text is matched whole);
- the count is within LIMIT_PCT of the dependent LCAs `lca_cases` holds for the year.

Usage:
    python3 scripts/count_h1b_exemptions.py --fy 2026             # download the year's files, count, store
    python3 scripts/count_h1b_exemptions.py --fy 2026 --dry-run   # the same, printed, nothing stored
    python3 scripts/count_h1b_exemptions.py --fy 2026 --dir D     # read the files already in D
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path
from typing import Iterable

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_flag_disclosure import PERFORMANCE_PAGE, PROGRAMS, ParseStats, discover_all, download, iter_cases  # noqa: E402
from lib_db import Database, query_rows, read_doc, record_run, write_doc  # noqa: E402
from lib_gov_data import log  # noqa: E402
from lib_wage import FLAG_BAND, comparable_wage  # noqa: E402

SCRIPT = "count_h1b_exemptions.py"
DOC = "h1b_exemptions"
LIMIT_PCT = 1.0

# Each band's floor, in yearly dollars: 60,000 is the law's own line.
BANDS = (0, 60_000, 100_000, 150_000, 200_000)
CLAIMS = ("wage", "degree", "both", "none")
# STATUTORY_BASIS as the FY2026 files write it (read Dec 23 2026), whole, lower case.
BASIS = {
    "$60,000 or higher annual wage": "wage",
    "masters degree or higher in related specialty": "degree",
    "both $60,000 or higher in annual wage and masters degree or higher in related specialty": "both",
}
CARRY = ("support_h1b", "statutory_basis", "full_time")
LCA = {
    **PROGRAMS["lca"],
    "columns": {**PROGRAMS["lca"]["columns"], "support_h1b": ["SUPPORT_H1B"], "statutory_basis": ["STATUTORY_BASIS"],
                "full_time": ["FULL_TIME_POSITION"]},
    "carry": CARRY,
}


class Refusal(Exception):
    """A file or a count this script won't store."""


def claim(support: str | None, basis: str | None) -> str:
    """What an H-1B-dependent LCA claims: a basis, or "none" when it says it isn't only for exempt workers."""
    said = (support or "").strip().lower()
    named = " ".join((basis or "").split()).lower()
    if said in ("no", "n") and not named:
        return "none"
    if said in ("yes", "y") and named in BASIS:
        return BASIS[named]
    raise Refusal(f"an answer this script doesn't know: SUPPORT_H1B {support!r}, STATUTORY_BASIS {basis!r}")


def full_year_so_far(names: list[str], fy: int) -> list[str]:
    """The year's files in quarter order, or a refusal when one before the newest is missing."""
    at = {int(m.group(1)): n for n in names if (m := re.search(rf"FY{fy}_Q([1-4])\.xlsx$", n))}
    if not at or sorted(at) != list(range(1, max(at) + 1)):
        raise Refusal(f"FY{fy} needs every quarter up to its newest; found {sorted(names)}")
    return [at[q] for q in sorted(at)]


def count(rows: Iterable[dict], fy: int, files: list[str]) -> dict:
    """The document's figures from the files' rows, oldest file first."""
    kept: dict[str, tuple | None] = {}
    newest = ""
    for r in rows:
        newest = max(newest, r["decision_date"] or "")
        if r["case_status"] != "CERTIFIED" or r["visa_class"] != "H-1B" or r["h1b_dependent"] != 1:
            # An older file's certified LCA that a newer one shows withdrawn no longer counts.
            if r["case_number"] in kept:
                kept[r["case_number"]] = None
            continue
        pay = comparable_wage(r["wage"], r["wage_unit"]) if r["wage_unit"] else None
        if pay is not None and not FLAG_BAND[0] <= pay <= FLAG_BAND[1]:
            pay = None
        part_time = (r["full_time"] or "").strip().lower() in ("n", "no")
        kept[r["case_number"]] = (pay, claim(r["support_h1b"], r["statutory_basis"]), part_time)
    lcas = [v for v in kept.values() if v is not None]
    if not lcas:
        raise Refusal(f"no certified H-1B-dependent LCA in {', '.join(files)}")
    by_band: dict[int | None, Counter] = {floor: Counter() for floor in (*BANDS, None)}
    odd = Counter()
    for pay, claimed, part_time in lcas:
        by_band[None if pay is None else max(b for b in BANDS if pay >= b)][claimed] += 1
        if pay is not None and pay < 60_000 and claimed in ("wage", "both"):
            odd["lcas"] += 1
            odd["part_time"] += part_time

    def shown(c: Counter) -> dict:
        return {"lcas": sum(c.values()), **{k: c[k] for k in CLAIMS}}

    return {
        "fy": fy,
        "files": files,
        "decided_through": newest,
        "all": shown(sum(by_band.values(), Counter())),
        "bands": [{"from": floor, "under": under, **shown(by_band[floor])}
                  for floor, under in zip(BANDS, (*BANDS[1:], None))],
        "no_pay": shown(by_band[None]),
        "under_60k_on_wage": {"lcas": odd["lcas"], "part_time": odd["part_time"]},
        "source": PERFORMANCE_PAGE,
    }


def held(db, fy: int) -> int:
    return int(query_rows(db, "SELECT COUNT(*) FROM lca_cases WHERE fiscal_year = ? AND case_status = 'CERTIFIED' "
                              "AND visa_class = 'H-1B' AND h1b_dependent = 1", [fy])[0][0])


def check_held(doc: dict, ours: int) -> None:
    """The files' count against the same LCAs in `lca_cases`, which the ordinary load filled from the same files."""
    n = doc["all"]["lcas"]
    if abs(n - ours) > ours * LIMIT_PCT / 100:
        raise Refusal(f"{n:,} dependent LCAs in the files and {ours:,} in lca_cases for FY{doc['fy']}, over {LIMIT_PCT}% apart")
    doc["held"] = ours


def read_files(fy: int, folder: Path, local: bool) -> tuple[list[str], Iterable[dict]]:
    """The year's files, and their rows read one file at a time: a file is fetched when its turn comes, then removed."""
    urls = {} if local else dict(discover_all(LCA, fy))
    names = full_year_so_far([p.name for p in folder.iterdir()] if local else list(urls), fy)

    def rows() -> Iterable[dict]:
        for name in names:
            path = folder / name
            if not local:
                log(f"Downloading {name}")
                download(urls[name], str(path), referer=PERFORMANCE_PAGE)
            stats = ParseStats()
            yield from iter_cases(str(path), LCA, stats)
            missing = [f for f in (*CARRY, "h1b_dependent") if f not in stats.resolved]
            if missing:
                raise Refusal(f"{name} has no column for {', '.join(missing)}")
            log(f"  {name}: {stats.kept:,} LCAs")
            if not local:
                path.unlink()

    return names, rows()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--fy", type=int, required=True)
    ap.add_argument("--dir", type=Path, help="read the year's files from this folder instead of DOL")
    ap.add_argument("--dry-run", action="store_true", help="print the figures, open no database")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            names, rows = read_files(args.fy, args.dir or Path(tmp), args.dir is not None)
            doc = count(rows, args.fy, names)
        if db is None:
            log(json.dumps(doc, indent=1))
            return 0
        check_held(doc, held(db, args.fy))
        write_doc(db, DOC, doc)
        if read_doc(db, DOC) != doc:
            raise Refusal("the stored figures didn't read back")
    except BaseException as exc:  # noqa: BLE001 - the run row must name the failure
        if db is not None:
            record_run(db, SCRIPT, status="failed", rows_written=0, note=str(exc)[:200], started_at=started)
        if isinstance(exc, Refusal):
            log(f"::error::{exc}")
            return 1
        raise
    n = doc["all"]
    note = f"FY{args.fy}: {n['lcas']:,} dependent LCAs in {len(names)} files, {n['lcas'] - n['none']:,} claim the exemption"
    log(note)
    return 0 if record_run(db, SCRIPT, status="ok", rows_written=1, note=note, started_at=started) else 1


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""CBP's encounters at the borders, month by month since October 2020, by border, state, group and citizenship:
the table `cbp_encounters` and perm_docs['cbp_encounters'].

WHAT IT IS. U.S. Customs and Border Protection posts its nationwide encounter counts as CSV files on its Nationwide
Encounters page (https://www.cbp.gov/document/stats/nationwide-encounters): each file covers four fiscal years, the
newest one to date, by month, land border region, state, demographic group (single adults, families, unaccompanied
children, accompanied minors), citizenship and the law the encounter was processed under (Title 8). An encounter
counts an event, so one person met twice counts twice; it covers the Border Patrol between ports of entry and the
Office of Field Operations at them.

DISCOVERED, NEVER BUILT. The files' addresses are read from the page's own links (https on www.cbp.gov only), and the
"-state" file for each span is read. A fiscal year in several files is taken from the newest file that covers it, since
CBP revises a year's counts until it closes.

Usage:
    python3 scripts/ingest_cbp_encounters.py             # read and store
    python3 scripts/ingest_cbp_encounters.py --dry-run   # read and print; write nothing

Tests: python3 scripts/test_ingest_cbp_encounters.py
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import sys
import time
import urllib.parse
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402
from lib_db import Database, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import fetch, robots_allowed  # noqa: E402
from lib_month_lines import month_end  # noqa: E402
from lib_reference import sync_rows  # noqa: E402

SCRIPT = "ingest_cbp_encounters.py"
DATASET = "cbp-encounters"
DOC = "cbp_encounters"
TABLE = "cbp_encounters"
PAGE = "https://www.cbp.gov/document/stats/nationwide-encounters"
CRAWL_DELAY_S = 5
MAX_AGE_DAYS = 75
MONTHS = ("OCT", "NOV", "DEC", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP")
HEADER = ["Fiscal Year", "Month Grouping", "Month (abbv)", "Land Border Region", "State", "Demographic", "Citizenship",
          "Title of Authority", "Encounter Count"]
#: Sanity bounds from the FY2021 to FY2027 files: the nation's monthly total ran about 70,000 to 370,000.
MONTH_RANGE = (5_000, 1_000_000)
MIN_MONTHS = 36
SPAN = re.compile(r"nationwide-encounters-fy(\d{2})-fy(\d{2})[^/]*-state\.csv$", re.I)
FOLDER = re.compile(r"/files/(\d{4})-(\d{2})/")
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    month TEXT NOT NULL, region TEXT NOT NULL, state TEXT NOT NULL, demographic TEXT NOT NULL, citizenship TEXT NOT NULL,
    authority TEXT NOT NULL, fy INTEGER NOT NULL, encounters INTEGER NOT NULL,
    PRIMARY KEY (month, region, state, demographic, citizenship, authority))"""]
COLS = ("month", "region", "state", "demographic", "citizenship", "authority", "fy", "encounters")
DEMOGRAPHICS = {"Single Adults": "Single adults", "FMUA": "Families (adults and children together)",
                "UC / Single Minors": "Unaccompanied children", "UAC": "Unaccompanied children",
                "Accompanied Minors": "Accompanied minors"}


class Refusal(Exception):
    """The page or a file isn't what this loader reads; nothing is stored."""


def log(msg: str) -> None:
    print(msg, flush=True)


def state_files(html: str) -> list[dict]:
    """Each state file the page links: its address, the fiscal years it covers and the month its folder dates it."""
    out, seen = [], set()
    for href in re.findall(r'href="([^"]+\.csv)"', html, re.I):
        url = urllib.parse.urljoin(PAGE, href.replace("&amp;", "&"))
        parts = urllib.parse.urlsplit(url)
        m = SPAN.search(parts.path)
        if parts.scheme != "https" or parts.hostname != "www.cbp.gov" or not m or url in seen:
            continue
        seen.add(url)
        folder = FOLDER.search(parts.path)
        out.append({"url": url, "first": 2000 + int(m.group(1)), "last": 2000 + int(m.group(2)),
                    "posted": f"{folder.group(1)}-{folder.group(2)}" if folder else ""})
    return sorted(out, key=lambda f: (f["posted"], f["last"]))


def newest_for_each_year(files: list[dict]) -> dict[int, dict]:
    """Each fiscal year's file: the newest one covering it."""
    out: dict[int, dict] = {}
    for f in files:
        for fy in range(f["first"], f["last"] + 1):
            out[fy] = f
    return out


def month_key(fy: int, abbv: str) -> str:
    i = MONTHS.index(abbv.upper())
    return f"{fy - 1 if i < 3 else fy}-{(i + 9) % 12 + 1:02d}"


def parse(text: str, years: set[int]) -> dict[tuple, int]:
    """One state file's rows for the fiscal years asked, summed by (month, region, state, group, citizenship, law)."""
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        raise Refusal(f"the file's columns changed: {rows[0] if rows else 'empty'}")
    out: dict[tuple, int] = defaultdict(int)
    for r in rows[1:]:
        if len(r) < len(HEADER) or not r[0].strip():
            continue
        fy = int(re.match(r"\d{4}", r[0].strip()).group(0))
        if fy not in years:
            continue
        try:
            n = int(r[8].replace(",", ""))
        except ValueError as exc:
            raise Refusal(f"a count that isn't a number: {r[8]!r}") from exc
        key = (month_key(fy, r[2].strip()), r[3].strip(), r[4].strip() or "Unknown", r[5].strip(), r[6].strip(),
               r[7].strip(), fy)
        out[key] += n
    return out


def summary(cells: dict[tuple, int]) -> dict:
    """The page's figures: each month's total by border region and by group, and each citizenship's last 12 months."""
    by_month: dict[str, dict] = {}
    for (month, region, _state, demo, cit, _law, _fy), n in cells.items():
        m = by_month.setdefault(month, {"month": month, "total": 0, "regions": defaultdict(int), "groups": defaultdict(int)})
        m["total"] += n
        m["regions"][region] += n
        m["groups"][DEMOGRAPHICS.get(demo, demo)] += n
    months = [dict(m, regions=dict(m["regions"]), groups=dict(m["groups"])) for _, m in sorted(by_month.items())]
    last12 = {m["month"] for m in months[-12:]}
    cit: dict[str, int] = defaultdict(int)
    states: dict[str, int] = defaultdict(int)
    for (month, _region, state, _demo, c, _law, _fy), n in cells.items():
        if month in last12:
            cit[c] += n
            states[state] += n
    return {"months": months,
            "citizenship": sorted(({"name": k, "n": v} for k, v in cit.items()), key=lambda x: -x["n"]),
            "states": sorted(({"state": k, "n": v} for k, v in states.items()), key=lambda x: -x["n"])}


def check(doc: dict) -> None:
    months = doc["months"]
    if len(months) < MIN_MONTHS:
        raise Refusal(f"only {len(months)} months read")
    for m in months:
        if not MONTH_RANGE[0] <= m["total"] <= MONTH_RANGE[1]:
            raise Refusal(f"{m['month']}: {m['total']:,} encounters is outside {MONTH_RANGE}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and print; write nothing")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    read_on = today_et().isoformat()
    try:
        linked = state_files(fetch(PAGE).decode("utf-8", errors="replace"))
        # A file under a path CBP's robots.txt closes to scripts (its older /assets/documents/ copies) is left out; its
        # years come from the newest readable file that covers them, or aren't shown.
        files = [f for f in linked if robots_allowed(f["url"])]
        for f in linked:
            if f not in files:
                log(f"left out, robots.txt closes its path: {f['url'].rsplit('/', 1)[-1]}")
        if not files:
            raise Refusal("CBP's page links no state encounter files")
        plan = newest_for_each_year(files)
        cells: dict[tuple, int] = {}
        for f in {id(f): f for f in plan.values()}.values():
            years = {fy for fy, g in plan.items() if g is f}
            time.sleep(CRAWL_DELAY_S)
            got = parse(fetch(f["url"], referer=PAGE).decode("utf-8-sig", errors="replace"), years)
            log(f"{f['url'].rsplit('/', 1)[-1]}: FY{min(years)} to FY{max(years)}, {len(got):,} cells")
            cells.update(got)
        doc = {"read_on": read_on, "source": PAGE, "files": [f["url"] for f in files],
               "newest": files[-1]["posted"], **summary(cells)}
        check(doc)
        last = doc["months"][-1]
        note = (f"{len(doc['months'])} months {doc['months'][0]['month']} to {last['month']}; {last['month']} "
                f"{last['total']:,} encounters; {len(cells):,} rows")
        log(note)
        if db is None:
            return 0
        db.script(DDL)
        rows = [(k[0], k[1], k[2], k[3], k[4], k[5], k[6], n) for k, n in cells.items()]
        sync_rows(db, TABLE, COLS[:6], COLS, rows, pause_s=0.2)
        write_doc(db, DOC, doc)
        stamp_freshness(db, DATASET, as_of=month_end(last["month"]), source=PAGE, cadence="Monthly", note=note[:500],
                        max_age_days=MAX_AGE_DAYS)
        return 0 if record_run(db, SCRIPT, status="ok", rows_written=len(rows), note=note[:300], started_at=started) else 1
    except Refusal as exc:
        log(f"REFUSED: {exc}")
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Load SEVP's certified school list: every campus that may take F-1 or M-1 students.

WHAT IT IS. DHS's Student and Exchange Visitor Program publishes one PDF of the schools and campuses certified to
enrol F (academic) and M (vocational) students, linked from the school search on studyinthestates.dhs.gov. The file is
named and headed with its date. Each row is a school, a campus, whether it takes F and M students, its city, its state
and its campus code. It holds no student counts (those are SEVIS by the Numbers).

HOW IT'S READ. The link is read from the page on every run, never built. A file whose date is already held is skipped.
The PDF is a spreadsheet printed to pages: a long name runs under the next column, so words read by position come out
mixed. The text objects in the file are still one per cell, so cells are read as unbroken runs of characters in the
file's own order and placed in a column by where each starts.

A campus that leaves the list keeps its row, marked `dropped`. A file that parses to too few campuses, a repeated
campus code or a row that doesn't fit writes nothing.

    python3 scripts/ingest_sevp_schools.py               # read the page, load a newer list
    python3 scripts/ingest_sevp_schools.py --dry-run     # parse and check, write nothing
    python3 scripts/ingest_sevp_schools.py --local FILE  # parse a PDF on disk instead of fetching
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import pathlib
import re
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import Database, query_dicts, record_run, stamp_freshness  # noqa: E402
from lib_gov_data import discover_links, fetch  # noqa: E402
from lib_withheld import env_entries, unlisted_school_names  # noqa: E402

HOST = "https://studyinthestates.dhs.gov"
PAGE = f"{HOST}/school-search"
TABLE = "sevp_schools"
DATASET = "sevp-schools"
SCRIPT = "ingest_sevp_schools.py"

# The list held 15,000 lines on Dec 16 2026; far fewer means the file wasn't read whole.
MIN_CAMPUSES = 10_000
# Where each column after the first starts, in PDF points: campus, F, M, city, state, code.
COLUMN_EDGES = (240, 385, 400, 414, 485, 505)
# Where the F flag and the city start, exactly (every page of the Dec 16 2026 list). A clipped name can end right where
# the next cell starts, so the two read as one run; these positions part them.
F_STARTS = (390.0, 390.72, 390.96)
CITY_START = 416.4
# Rows sit 12 points apart or more; a wrapped name's lines are closer to their own row's code than that.
WRAP_REACH = 9
CODE = re.compile(r"^[A-Z]{3}\d{3}[A-Z]\d{8}$")
UPDATED = re.compile(r"Updated\s+([A-Z][a-z]+ \d{1,2}, \d{4})")


class Refusal(Exception):
    """A list that must not be written, with the reason."""


def log(msg: str) -> None:
    print(msg, flush=True)


def runs(chars: list[dict]) -> list[tuple[float, float, str]]:
    """(top, x0, text) for each unbroken run of characters in the file's order: one per cell."""
    out: list[list] = []
    prev = None
    for c in chars:
        starts_cell = (abs(c["x0"] - CITY_START) < 0.02
                       or (c["text"] in "YN" and any(abs(c["x0"] - x) < 0.02 for x in F_STARTS)))
        if prev is not None and not starts_cell and abs(c["top"] - prev["top"]) < 2 and -0.8 <= c["x0"] - prev["x1"] <= 0.8:
            out[-1][2] += c["text"]
        else:
            out.append([round(float(c["top"]), 1), float(c["x0"]), c["text"]])
        prev = c
    return [(a, b, t) for a, b, t in out]


def campus_rows(cells: list[tuple[float, float, str]]) -> list[dict]:
    """A page's campuses. A row is anchored by its campus code; a long name wraps onto a second line, so every other
    cell joins the code nearest it, and a cell near none (a heading, a page number) is left out."""
    anchors = [top for top, _, t in cells if CODE.match(t.strip())]
    lines: dict[float, list[tuple[float, float, str]]] = {a: [] for a in anchors}
    for top, x0, text in cells:
        near = min(anchors, key=lambda a: abs(a - top), default=None)
        if near is not None and abs(near - top) <= WRAP_REACH:
            lines[near].append((top, x0, text))
    out = []
    for anchor in sorted(lines):
        cols = [""] * (len(COLUMN_EDGES) + 1)
        for _, x0, text in sorted(lines[anchor]):
            cols[sum(x0 >= edge for edge in COLUMN_EDGES)] += text
        school, campus, f1, m1, city, state, code = (" ".join(c.split()) for c in cols)
        if not state and re.search(r"[A-Za-z][A-Z]{2}$", city):
            city, state = city[:-2].strip(), city[-2:]  # a long city name runs into the state
        if not (school and f1 in ("Y", "N") and m1 in ("Y", "N") and re.fullmatch(r"[A-Z]{2}", state) and CODE.match(code)):
            raise Refusal(f"a row that doesn't fit the columns: {cols}")
        out.append({"code": code, "school": school, "campus": campus, "f1": int(f1 == "Y"), "m1": int(m1 == "Y"),
                    "city": city, "state": state})
    return out


def listed_on(first_page_text: str) -> str:
    found = UPDATED.search(first_page_text)
    if not found:
        raise Refusal("the list's first page carries no 'Updated <date>'")
    return dt.datetime.strptime(found.group(1), "%B %d, %Y").date().isoformat()


def check(rows: list[dict]) -> None:
    if len(rows) < MIN_CAMPUSES:
        raise Refusal(f"{len(rows)} campuses, under the floor of {MIN_CAMPUSES}")
    codes = [r["code"] for r in rows]
    if len(set(codes)) != len(codes):
        raise Refusal(f"{len(codes) - len(set(codes))} campus codes appear twice")


def parse(blob: bytes) -> tuple[str, list[dict]]:
    import pdfplumber  # imported here so the parser tests need no PDF library

    rows: list[dict] = []
    day = ""
    with pdfplumber.open(io.BytesIO(blob)) as pdf:
        for i, page in enumerate(pdf.pages):
            if i == 0:
                day = listed_on(page.extract_text() or "")
            rows += campus_rows(runs(page.chars))
            page.flush_cache()
    check(rows)
    return day, rows


def store(db: Database, day: str, rows: list[dict]) -> int:
    db.execute(f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        campus_code TEXT PRIMARY KEY, school TEXT NOT NULL, campus TEXT NOT NULL, f1 INTEGER NOT NULL,
        m1 INTEGER NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, listed_on TEXT NOT NULL,
        first_seen TEXT NOT NULL, dropped INTEGER NOT NULL DEFAULT 0)""")
    cols = ["campus_code", "school", "campus", "f1", "m1", "city", "state", "listed_on", "first_seen", "dropped"]
    holes = "(" + ",".join("?" * len(cols)) + ")"
    keep = ", ".join(f"{c} = excluded.{c}" for c in cols if c not in ("campus_code", "first_seen"))
    for i in range(0, len(rows), 100):
        chunk = rows[i:i + 100]
        db.execute(
            f"INSERT INTO {TABLE} ({', '.join(cols)}) VALUES " + ",".join([holes] * len(chunk))
            + f" ON CONFLICT(campus_code) DO UPDATE SET {keep}",
            [v for r in chunk for v in (r["code"], r["school"], r["campus"], r["f1"], r["m1"], r["city"], r["state"], day, day, 0)])
    # A campus this list doesn't name carries an older date: it left the list.
    db.execute(f"UPDATE {TABLE} SET dropped = 1 WHERE listed_on < ? AND dropped = 0", [day])
    held = int(db.scalar(f"SELECT count(*) FROM {TABLE} WHERE dropped = 0") or 0)
    if held != len(rows):
        raise Refusal(f"{held} campuses held for {day}, {len(rows)} parsed")
    return held


def held_day(db: Database) -> str | None:
    if not db.scalar("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [TABLE]):
        return None
    return db.scalar(f"SELECT max(listed_on) FROM {TABLE}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--local", help="parse this PDF instead of fetching")
    args = ap.parse_args(argv)
    started = int(time.time() * 1000)
    db = None if args.dry_run else Database()
    try:
        if args.local:
            blob = pathlib.Path(args.local).read_bytes()
        else:
            html = fetch(PAGE).decode("utf-8", errors="replace")
            found = discover_links(html, r"certified-school-list.*\.pdf$", HOST)
            if len(found) != 1:
                raise Refusal(f"{len(found)} school list links on the page")
            blob = fetch(next(iter(found.values())), referer=PAGE)
        day, rows = parse(blob)
        log(f"  list of {day}: {len(rows):,} campuses, {sum(r['f1'] for r in rows):,} F, {sum(r['m1'] for r in rows):,} M")
        if db is None:
            return 0
        held = held_day(db)
        newer = held is None or day > held
        written = store(db, day, rows) if newer else 0
        stamp_freshness(db, DATASET, as_of=max(day, held or day), source=PAGE, cadence="Weekly",
                        note="SEVP's certified school list", max_age_days=90)
        # A removal hides a school's names by the lists' spellings. Only the owner's `withhold.py refresh` can add
        # one, so a name it lacks is a failed run someone hears about. Counted, never printed.
        entries = env_entries()
        unlisted = unlisted_school_names(lambda s, a: query_dicts(db, s, a), entries or [])
        said = f"list of {day}" + ("" if newer else " already held")
        if entries is None:
            said += "; the withheld lists couldn't be read"
        if unlisted:
            said = f"{unlisted} school names of a withheld employer aren't in the lists; run `withhold.py refresh`"
        failed = bool(unlisted) or entries is None
        if failed:
            log(f"::warning::{said}")
        record_run(db, SCRIPT, status="failed" if failed else "ok", rows_written=written, note=said, started_at=started)
        return 1 if failed else 0
    except Exception as e:  # any failure is a recorded failed run, never a silent one
        log(f"REFUSED: {e}")
        if db:
            record_run(db, SCRIPT, status="failed", rows_written=0, note=str(e)[:300], started_at=started)
        return 1


if __name__ == "__main__":
    sys.exit(main())

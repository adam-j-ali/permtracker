#!/usr/bin/env python3
"""Each day, read the pages where the agencies list their own forms and reports, and name what the site says nothing about.

WHY: a form or a report was missed whenever nobody went back to the agency's own list (USCIS's office-by-office N-400
file, its yearly files). The lists themselves are the check: scripts/data/agency_lists.json says which pages, and every
name on them has a line on this side, either what reads it or why nothing does.

    python3 scripts/watch_agency_lists.py            # read, compare, record (the daily job)
    python3 scripts/watch_agency_lists.py --dry-run  # read and compare only

What it finds goes to perm_docs['agency_lists'], which check_ingest_health.py reads into the morning report. A name new on
a page, or gone from it, is news for a person, never a failure. A page that can't be read, or holds fewer names than it
must, fails the run after the others are read, and the doc keeps that list's last good reading.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import sys
import time
from pathlib import Path

from lib_db import Database, dicts_of, record_run, write_doc
from lib_days import today_et
from lib_gov_data import fetch, log

SCRIPT = "watch_agency_lists.py"
DOC = "agency_lists"
DATA = Path(__file__).resolve().parent / "data"
CONFIG = DATA / "agency_lists.json"
PAUSE_S = 10  # between two reads: uscis.gov's and justice.gov's crawl delay


class LostList(Exception):
    """The page answered, but not with its list."""


def names_on(text: str, entry: dict) -> list[str]:
    """Every name the page lists, each once, as the list knows it."""
    found = (html.unescape(m.group(1)).strip() for m in re.finditer(entry["find"], text))
    strip = entry.get("strip")
    names = sorted({re.sub(strip, "", n) if strip else n for n in found} - {""})
    if len(names) < entry["atLeast"]:
        raise LostList(f"{len(names)} names on {entry['page']}, where at least {entry['atLeast']} are expected")
    return names


def known_names(entry: dict) -> set[str]:
    """The names this side has a line for: the entry's own, or the file's it points to."""
    known = entry["known"]
    if isinstance(known, str):
        known = json.loads((DATA / known).read_text())["forms"]
    return set(known)


def compare(listed: list[str], known: set[str]) -> dict[str, list[str]]:
    return {"added": sorted(set(listed) - known), "gone": sorted(known - set(listed))}


def read_all(entries: list[dict], held: dict, today: str, read=fetch, pause=time.sleep) -> tuple[dict, list[str]]:
    """Every list's reading, and what couldn't be read. A list that failed keeps its last good reading."""
    out, failed = {}, []
    for i, entry in enumerate(entries):
        if i:
            pause(PAUSE_S)
        try:
            listed = names_on(read(entry["page"]).decode("utf-8", "replace"), entry)
        except (LostList, OSError, RuntimeError) as exc:
            failed.append(f"{entry['id']}: {exc}")
            if entry["id"] in held:
                out[entry["id"]] = held[entry["id"]]
            continue
        out[entry["id"]] = {"agency": entry["agency"], "what": entry["what"], "page": entry["page"], "readOn": today,
                            "listed": len(listed), **compare(listed, known_names(entry))}
    return out, failed


def said(reading: dict) -> str:
    """One list's reading in a line of the run's note."""
    bits = [f"{reading['listed']} {reading['agency']} {reading['what']}s"]
    bits += [f"{word}: {', '.join(reading[key])}" for key, word in (("added", "new"), ("gone", "gone")) if reading[key]]
    return ", ".join(bits)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="read and compare only")
    dry = ap.parse_args().dry_run
    started = dt.datetime.now(dt.timezone.utc).timestamp()
    entries = json.loads(CONFIG.read_text())["lists"]
    db = None if dry else Database()
    row = dicts_of(db.execute("SELECT json FROM perm_docs WHERE key = ?", [DOC])) if db else []
    readings, failed = read_all(entries, json.loads(row[0]["json"]) if row else {}, today_et().isoformat())
    note = "; ".join([said(r) for r in readings.values()] + [f"NOT READ {f}" for f in failed])
    log(note)
    if db:
        write_doc(db, DOC, readings)
        record_run(db, SCRIPT, status="failed" if failed else "ok", rows_written=len(readings) - len(failed), note=note,
                   started_at=started)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

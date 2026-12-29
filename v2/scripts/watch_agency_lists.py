#!/usr/bin/env python3
"""Each day, read the pages where the agencies list their own forms and reports, and name what the site says nothing about.

WHY: a form or a report was missed whenever nobody went back to the agency's own list (USCIS's office-by-office N-400
file, its yearly files). The lists themselves are the check: scripts/data/agency_lists.json says which pages, and every
name on them has a line on this side, either what reads it or why nothing does.

    python3 scripts/watch_agency_lists.py            # read, compare, record (the daily job)
    python3 scripts/watch_agency_lists.py --dry-run  # read and compare only

An entry reads its `page` and any `pages` after it, or (`walk`) the names another job already read off a list too long
to read twice. `fold` makes next quarter's file, or next year's, the same report; `as_one` names a family of files that
is one report. `byHand` in that file holds what no script may read.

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
import urllib.parse
from collections.abc import Callable
from pathlib import Path

from lib_db import Database, read_doc, record_run, write_doc
from lib_days import today_et
from lib_gov_data import fetch, log

SCRIPT = "watch_agency_lists.py"
DOC = "agency_lists"
DATA = Path(__file__).resolve().parent / "data"
CONFIG = DATA / "agency_lists.json"
PAUSE_S = 10  # between two reads: uscis.gov's and justice.gov's crawl delay
# What a fold takes out of a name so that only the report is left: its fiscal year and quarter, a month, a year, a
# day, a version and the words that mark a re-issue. A form number (i 140, h 2a) keeps its digits.
MONTH = r"(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)(?:uary|ruary|ch|il|ust|ember|ober)?"
DATED = (
    r"\b(?:pdf|xlsx?|csv) [\d ]*[kmg]b\b",  # a link's words ending in its size
    r"fy ?\d{2,4}(?: ?(?:q|qtr)? ?[1-4](?![0-9a-z]))*",
    r"\bfiscal year\b|\bfy\b",
    r"\b(?:[1-4](?:st|nd|rd|th) quarter|quarter [1-4]|(?:q|qtr) ?[1-4])\b|(?<=\d)q[1-4]\b",
    rf"(?<![a-z]){MONTH}(?![a-z])",
    r"(?<!\d)(?:19|20)\d\d(?!\d)|(?<![a-z0-9])\d{5,8}(?![a-z0-9])",
    r"\bv ?\d\b|\b(?:final|revised|updated|cleared|signed|dated|qtr)\b",
    r"\b\d{1,2}(?![a-z0-9])",
)
JOINED = ((r"\bperformance data\b", "performancedata"), (r"\b(i|h|l) (\d{3}|\d[ab]?)\b", r"\1\2"))


def fold(name: str) -> str:
    """A file's name or a link's words as the report they belong to."""
    n = urllib.parse.unquote(re.sub(r"<[^>]+>", " ", name)).lower()
    n = re.sub(r"\.(?:xlsx?|csv|pdf|pptx|docx|zip)$", "", n)
    n = " ".join(re.sub(r"[_\-\u2010\u2013.,:\u00ad()\[\]/\s]+", " ", n).split())
    for token in DATED:
        n = re.sub(token, " ", n)
    n = " ".join(n.split())
    for pattern, joined in JOINED:
        n = re.sub(pattern, joined, n)
    return re.sub(r"(?: (?:as of|as|of|thru|through|for|to|and))+$", "", n)


class LostList(Exception):
    """The page answered, but not with its list."""


def names_on(text: str, entry: dict) -> list[str]:
    """Every name the page lists, each once, as the list knows it."""
    found = (html.unescape(m.group(1)).strip() for m in re.finditer(entry["find"], text))
    strip = entry.get("strip")
    if entry.get("fold"):
        found = (fold(n) for n in found)
    if strip:
        found = (re.sub(strip, "", n).strip() for n in found)
    one = entry.get("as_one", [])
    names = sorted({next((name for pattern, name in one if re.search(pattern, n)), n) for n in found} - {""})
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


def text_of(entry: dict, read: Callable, walks: Callable, pause: Callable, today: str) -> tuple[str, str]:
    """What the entry's names are read from, and the day it was read."""
    if "walk" in entry:
        walk = walks(entry["walk"])
        if not walk:
            raise LostList(f"no names held in perm_docs['{entry['walk']}']")
        return "\n".join(walk["names"]), walk["readOn"]
    texts = []
    for i, page in enumerate([entry["page"], *entry.get("pages", [])]):
        if i:
            pause(PAUSE_S)
        texts.append(read(page).decode("utf-8", "replace"))
    return "\n".join(texts), today


def read_all(entries: list[dict], held: dict, today: str, read=fetch, pause=time.sleep,
             walks=lambda _: None) -> tuple[dict, list[str]]:
    """Every list's reading, and what couldn't be read. A list that failed keeps its last good reading."""
    out, failed = {}, []
    for i, entry in enumerate(entries):
        if i:
            pause(PAUSE_S)
        try:
            text, read_on = text_of(entry, read, walks, pause, today)
            listed = names_on(text, entry)
        except (LostList, OSError, RuntimeError) as exc:
            failed.append(f"{entry['id']}: {exc}")
            if entry["id"] in held:
                out[entry["id"]] = held[entry["id"]]
            continue
        out[entry["id"]] = {"agency": entry["agency"], "what": entry["what"], "page": entry["page"], "readOn": read_on,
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
    if not db:
        walked = [e["id"] for e in entries if "walk" in e]
        log(f"not compared without the database: {', '.join(walked)}")
        entries = [e for e in entries if "walk" not in e]
    held = (read_doc(db, DOC) or {}) if db else {}
    readings, failed = read_all(entries, held, today_et().isoformat(), walks=lambda key: read_doc(db, key))
    note = "; ".join([said(r) for r in readings.values()] + [f"NOT READ {f}" for f in failed])
    log(note)
    if db:
        write_doc(db, DOC, readings)
        record_run(db, SCRIPT, status="failed" if failed else "ok", rows_written=len(readings) - len(failed), note=note,
                   started_at=started)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

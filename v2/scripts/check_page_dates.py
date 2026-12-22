#!/usr/bin/env python3
"""Each morning, the date each live page prints for its data, against the date the database holds.

WHY. A page keeps its render for its window (a day, a week, 30 days), and the refresh routes expire it when its data
moves. A refresh that misses (a list that never named the page, a job that asked for nothing, a refusal nobody read)
leaves the page printing older figures under an older date, and nothing turned red: every check read either the
database or the page, never one against the other (Dec 2 2026).

WHAT IT DOES. It reads every public page (pages(), one request at a time) through nginx on the server
(127.0.0.1:8081 with the site's own Host, the way scripts/site_audit.py reads the site), takes the stamps
DataProvenance writes beside every source line (`data-dataset`, `data-as-of`: the date that render printed), and
compares each with `data_freshness.as_of`. Dates are compared at the source's own grain, a month or a quarter by its
last day (check_ingest_health.parse_as_of).

WHAT IT SAYS. A page two days or more behind the database is a failure (BEHIND_DAYS): the run's row in ingest_runs is `failed` and
names each page, which the morning report's health section prints (check_ingest_health, RUNS BROKEN), and the script
exits 1. A page that couldn't be read is a failure too, named apart: a page the check didn't read is never a page that
was current. Datasets no page in the list showed are named in the run's note, so what isn't checked is on the record.

    python3 scripts/check_page_dates.py                  # on the server (permtracker-sweep ingest-health, 6 AM ET)
    python3 scripts/check_page_dates.py --base http://127.0.0.1:3000 --freshness-file f.json --no-record  # a probe
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time
from html.parser import HTMLParser

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from check_ingest_health import parse_as_of  # noqa: E402 - one reading of a dataset's date, the health check's
from site_audit import BASE, Upstream, fetch_page  # noqa: E402 - the site's own front door, as the audit reads it

SCRIPT = "check_page_dates.py"
# Every public page of known-routes.json is read (Dec 22 2026: until then only a list by hand, so a page nobody had listed
# could fall behind unseen), and these, which it doesn't hold: the homepage
# and one page of each family.
# A dataset no page shows is named in the run's note as unchecked.
ROUTES = pathlib.Path(__file__).resolve().parent / "known-routes.json"
SAMPLES = [
    "/",
    "/changelog/corrections",
    "/perm-employers/google-llc",
    "/uscis-processing-times/i-140",
    "/uscis-processing-times/i-485",
    "/i485-by-field-office/houston-texas",
    "/consular-posts/new-delhi",
]
# A page this many days or more behind the database is named. One day's lag is every page's own window: a page
# re-renders within a day, and a daily "checked" date (debarments, 3:16 AM) or the morning sweep's (perm-case-status,
# 5:27 AM) moves before the 6 AM check while the page still shows the day before (Dec 5, 7 and 8 2026, each a false
# failure). Two days is a refresh that truly missed; a monthly or quarterly source misses by weeks, caught at once.
BEHIND_DAYS = 2
# Between two pages, so the check never takes the site's load at once.
PAUSE_S = 0.5


def pages() -> list[str]:
    """Every public page the routes file names, then the samples, each once."""
    routes = [r for r in json.loads(ROUTES.read_text()) if isinstance(r, str) and "[" not in r]
    return list(dict.fromkeys([*routes, *SAMPLES]))


class Stamps(HTMLParser):
    """Every (dataset, as_of) pair a page's DataProvenance stamped, in page order."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.found: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("data-dataset"):
            self.found.append((str(a["data-dataset"]), str(a.get("data-as-of") or "")))


def stamps_of(html: str) -> list[tuple[str, str]]:
    p = Stamps()
    p.feed(html)
    return p.found


def behind(page_as_of: str, db_as_of: str) -> int | None:
    """Days the page's date trails the database's, or None when either can't be read as a date."""
    page, held = parse_as_of(page_as_of), parse_as_of(db_as_of)
    if page is None or held is None:
        return None
    return (held - page).days


def compare(read: dict[str, list[tuple[str, str]]], held: dict[str, str]) -> tuple[list[dict], set[str]]:
    """(each page and dataset BEHIND_DAYS or more behind, the datasets some page showed). `read`: path -> its stamps."""
    late: list[dict] = []
    seen: set[str] = set()
    for path, stamps in read.items():
        oldest: dict[str, str] = {}  # a page that stamps a dataset twice is as current as its older stamp
        for dataset, as_of in stamps:
            seen.add(dataset)
            gap, known = behind(as_of, held.get(dataset, "")), behind(oldest.get(dataset, ""), held.get(dataset, ""))
            if dataset not in oldest or (gap is not None and (known is None or gap > known)):
                oldest[dataset] = as_of
        for dataset, as_of in oldest.items():
            days = behind(as_of, held.get(dataset, ""))
            if days is not None and days >= BEHIND_DAYS:
                late.append({"path": path, "dataset": dataset, "page": as_of, "db": held[dataset], "days": days})
    return sorted(late, key=lambda x: (-x["days"], x["path"], x["dataset"])), seen


def note_of(late: list[dict], unread: list[str], read: int, seen: set[str], held: dict[str, str]) -> str:
    """The run's note, the part a person acts on first: the morning report shows its first 160 characters."""
    parts = []
    if late:
        named = "; ".join(f"{x['path']} shows {x['dataset']} {x['page']}, the database holds {x['db']}" for x in late)
        parts.append(f"{len(late)} page date(s) behind the database: {named}")
    if unread:
        parts.append(f"{len(unread)} page(s) not read: {', '.join(unread)}")
    unchecked = sorted(set(held) - seen)
    parts.append(f"{read} pages read, {len(seen)} datasets checked"
                 + (f"; no page in the list shows {len(unchecked)}: {', '.join(unchecked)}" if unchecked else ""))
    return "; ".join(parts)


def read_pages(up: Upstream, pages: list[str], *, pause: float = PAUSE_S, sleep=time.sleep) -> tuple[dict, list[str]]:
    """(path -> its stamps, the paths that couldn't be read)."""
    read: dict[str, list[tuple[str, str]]] = {}
    unread: list[str] = []
    for i, path in enumerate(pages):
        if i:
            sleep(pause)
        got = fetch_page(up, path, sleep=sleep)
        if got.get("html") is None:
            unread.append(f"{path} ({got.get('finalStatus') or got.get('error') or got.get('status')})")
            continue
        read[path] = stamps_of(got["html"])
    return read, unread


def held_dates(path: str | None) -> dict[str, str]:
    """data_freshness's as_of by dataset: from the database, or from a file for a probe."""
    if path:
        return {str(k): str(v) for k, v in json.loads(pathlib.Path(path).read_text()).items()}
    from lib_db import Database, query_rows  # noqa: PLC0415 - only on the server
    return {str(d): str(a) for d, a in query_rows(Database(), "SELECT dataset, as_of FROM data_freshness") if a}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--base", default=BASE, help="the front door to read through (nginx on the server)")
    ap.add_argument("--pages", nargs="*", help="these pages instead of the list")
    ap.add_argument("--freshness-file", help="the database's dates from a JSON file {dataset: as_of}, for a probe")
    ap.add_argument("--no-record", action="store_true", help="write no row to ingest_runs")
    args = ap.parse_args(argv)
    started = time.time()
    held = held_dates(args.freshness_file)
    if not held:
        print("FAIL: data_freshness read empty; nothing to compare a page against")
        return 2
    read, unread = read_pages(Upstream(args.base), args.pages or pages())
    late, seen = compare(read, held)
    for path, stamps in read.items():
        print(f"{path}: {len(stamps)} stamp(s)")
    for x in late:
        print(f"BEHIND {x['path']}: {x['dataset']} {x['page']} on the page, {x['db']} in the database ({x['days']} days)")
    for u in unread:
        print(f"NOT READ {u}")
    note = note_of(late, unread, len(read), seen, held)
    status = "failed" if late or unread else "ok"
    print(f"{status}: {note}")
    if not args.no_record:
        from lib_db import Database, record_run  # noqa: PLC0415
        record_run(Database(), SCRIPT, status=status, rows_written=len(read), note=note, started_at=started)
    return 1 if late or unread else 0


if __name__ == "__main__":
    sys.exit(main())

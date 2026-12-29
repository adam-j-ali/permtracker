#!/usr/bin/env python3
"""Green cards and new citizens by country of birth, class and state, from Homeland Security's yearbook, into perm_docs.

    python3 scripts/ingest_ohss_yearbook.py [--dry-run]

Finds the newest yearbook's two workbooks on its own page and the state data file on the state data page, and writes
perm_docs['ohss_yearbook']: {fy, greenCards: {years, total, countries}, classes, classesByCountry, citizens: {years,
total, countries}, history: [{fy, greenCards, citizens}], states, files, readOn}. Nothing changes until one of the
three files does. A file that doesn't read keeps the stored copy, and the run ends red with the reason."""
from __future__ import annotations

import argparse
import html
import io
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_days import today_et  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402
from lib_ohss_yearbook import OhssError, classes, classes_by_country, countries, series, states  # noqa: E402

HOST = "https://ohss.dhs.gov"
PAGE = f"{HOST}/topics/immigration/yearbook"
STATE_PAGE = f"{HOST}/topics/immigration/state-immigration-data"
DOC = "ohss_yearbook"
DATASET = "ohss-yearbook"
SCRIPT = "ingest_ohss_yearbook.py"
GAP = 10


def links(page: str) -> list[tuple[str, str]]:
    """[(title, address)] for the workbooks and data files a page links."""
    out = []
    for m in re.finditer(r'<a[^>]+href="([^"]+\.(?:xlsx|csv))"[^>]*>((?:(?!</a>)[\s\S])*?)</a>', page):
        title = html.unescape(" ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split()))
        url = m.group(1)
        out.append((title, url if url.startswith("http") else HOST + url))
    return out


def newest_year(page: str) -> int:
    years = [int(y) for y in re.findall(r'href="/topics/immigration/yearbook/(20\d\d)"', page)]
    if not years:
        raise OhssError("no yearbook year on the yearbook page")
    return max(years)


def find(year_page: str, state_page: str) -> dict[str, str]:
    """{permanent, citizens, states: address} by the titles the pages give the files."""
    wanted = {
        "permanent": (year_page, r"^Lawful Permanent Residents \d{4} Data Tables"),
        "citizens": (year_page, r"Naturalizations \d{4} Data Tables"),
        "states": (state_page, r"State Immigration Data Flat File"),
    }
    out = {}
    for key, (page, pattern) in wanted.items():
        found = [url for title, url in links(page) if re.search(pattern, title)]
        if not found:
            raise OhssError(f"no {key} file on the page")
        out[key] = found[0]
    return out


def sheets(data: bytes, *names: str) -> list[list[tuple]]:
    import openpyxl  # the server and the Mac both have it; the tests never reach here

    book = openpyxl.load_workbook(io.BytesIO(data), read_only=True)
    missing = [n for n in names if n not in book.sheetnames]
    if missing:
        raise OhssError(f"the workbook lacks {', '.join(missing)}")
    return [list(book[n].iter_rows(values_only=True)) for n in names]


def document(fy: int, files: dict[str, str], data: dict[str, bytes]) -> dict:
    history, by_country, by_class, mix = sheets(data["permanent"], "Table 1", "Table 3", "Table 6", "Table 10")
    applications, citizens_by_country = sheets(data["citizens"], "Table 21", "Table 22")
    green = series(history, 1, 2)
    citizens = series(applications, 2, 7)
    out = {
        "fy": fy,
        "greenCards": countries(by_country),
        "classes": classes(by_class),
        "classesByCountry": classes_by_country(mix),
        "citizens": countries(citizens_by_country),
        "history": [{"fy": y, "greenCards": green.get(y), "citizens": citizens.get(y)} for y in sorted(set(green) | set(citizens))],
        "states": states(data["states"].decode("utf-8-sig")),
        "files": files,
        "readOn": today_et().isoformat(),
    }
    newest = {out["greenCards"]["years"][-1], out["citizens"]["years"][-1], out["classes"]["years"][-1], max(green)}
    if newest != {fy}:
        raise OhssError(f"the FY{fy} yearbook's tables end in {sorted(newest)}")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="read and print, write nothing")
    args = ap.parse_args()
    started = time.time()

    db = None
    stored: dict = {}
    if not args.dry_run:
        from lib_db import Database, read_doc  # noqa: E402

        db = Database()
        stored = read_doc(db, DOC) or {}
    out: dict | None = None
    problem = ""
    try:
        fy = newest_year(fetch(PAGE).decode("utf-8", "replace"))
        time.sleep(GAP)
        year_page = fetch(f"{PAGE}/{fy}", referer=PAGE).decode("utf-8", "replace")
        time.sleep(GAP)
        files = find(year_page, fetch(STATE_PAGE, referer=PAGE).decode("utf-8", "replace"))
        if files != stored.get("files"):
            data = {}
            for key, url in files.items():
                time.sleep(GAP)
                data[key] = fetch(url, referer=PAGE)
            out = document(fy, files, data)
    except OhssError as exc:
        problem = str(exc)
    if args.dry_run:
        if out:
            print(json.dumps(out, separators=(",", ":")))
        if problem:
            log(f"REFUSED: {problem}")
        return 1 if problem else 0

    from lib_db import record_run, stamp_freshness, write_doc  # noqa: E402

    if out:
        write_doc(db, DOC, out)
    fy = (out or stored).get("fy")
    if fy and not problem:
        stamp_freshness(db, DATASET, as_of=f"{fy}-09-30", source=PAGE, cadence="Yearly",
                        note="Homeland Security's yearbook: green cards and new citizens", max_age_days=900)
    note = f"refused: {problem}" if problem else f"read FY{fy}" if out else "nothing new"
    landed = record_run(db, SCRIPT, status="failed" if problem else "ok", rows_written=1 if out else 0, note=note,
                        started_at=started)
    if problem:
        log(f"REFUSED: {problem}")
    return 1 if problem or not landed else 0


if __name__ == "__main__":
    sys.exit(main())

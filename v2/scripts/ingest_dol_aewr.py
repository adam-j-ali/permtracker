#!/usr/bin/env python3
"""DOL's H-2A wage rates by state, every period its AEWR page lists, into perm_docs.

    python3 scripts/ingest_dol_aewr.py [--dry-run]

The files are linked from the page (an address is discovered there, never built); lib_dol_aewr reads them. Writes
perm_docs['dol_aewr']: {periods: [{from, to, kind, rates: {state: [...]}, url}], range: [{from, monthly}], files,
readOn}, oldest first; "single" rates hold one figure, "skill" rates four. A file already stored isn't fetched again.
A table that doesn't read keeps the stored copy, and the run ends red with the reason."""
from __future__ import annotations

import argparse
import datetime as dt
import html
import io
import json
import os
import re
import sys
import time
from urllib.parse import quote, urljoin

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_days import today_et  # noqa: E402
from lib_dol_aewr import AewrError, period_of, range_rates, skill_rates, squash, state_rates  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402

PAGE = "https://flag.dol.gov/wage-data/adverse-effect-wage-rates"
DOC = "dol_aewr"
DATASET = "dol-aewr"
SCRIPT = "ingest_dol_aewr.py"
# A period whose linked page carries no state table: DOL replaced the one-rate table with the workbook that October.
NO_TABLE = {("2025-08-29", "2026-01-19")}


def files_on(page: str) -> list[dict]:
    """The wage files the page links, oldest period first. The newest workbook's link gives no days: it starts the day
    after the workbook before it ends."""
    found: list[dict] = []
    current = None
    for m in re.finditer(r'href="([^"]+\.(?:pdf|xlsx))"[^>]*>((?:(?!</a>)[\s\S]){0,300}?)</a>', page):
        url = urljoin(PAGE, quote(html.unescape(m.group(1)), safe=":/%"))
        title = squash(html.unescape(re.sub(r"<[^>]+>", "", m.group(2))))
        workbook = url.endswith(".xlsx")
        if workbook and "AEWR" not in url.rsplit("/", 1)[1]:
            continue  # the Bureau of Labor Statistics' wage tables, held from their own source
        period = period_of(title)
        if period and period not in NO_TABLE:
            found.append({"from": period[0], "to": period[1], "url": url, "kind": "skill" if workbook else "single"})
        elif workbook and re.search(r"IFR AEWRs", title):
            current = url
    found.sort(key=lambda f: f["from"])
    workbooks = [f for f in found if f["kind"] == "skill"]
    if current and workbooks:
        start = dt.date.fromisoformat(workbooks[-1]["to"]) + dt.timedelta(days=1)
        found.append({"from": start.isoformat(), "to": None, "url": current, "kind": "skill"})
    return found


def read_file(data: bytes, kind: str) -> tuple[dict, str]:
    """(rates, the file's text for the range rate)."""
    if kind == "skill":
        import openpyxl

        sheet = openpyxl.load_workbook(io.BytesIO(data), data_only=True).worksheets[0]
        return skill_rates(list(sheet.iter_rows(values_only=True))), ""
    import pdfplumber  # the server and the Mac both have it; the tests never reach here

    with pdfplumber.open(io.BytesIO(data)) as doc:
        rows = [row for page in doc.pages for table in page.extract_tables() for row in table]
        return state_rates(rows), "\n".join(page.extract_text() or "" for page in doc.pages)


def build(page: str, stored: dict, get, problems: list[str]) -> tuple[dict, list[str]]:
    held = {p["from"]: p for p in stored.get("periods", [])}
    ranges = {r["from"]: r["monthly"] for r in stored.get("range", [])}
    changed: list[str] = []
    listed = files_on(page)
    if not listed:
        problems.append("no wage file is linked from DOL's AEWR page")
    for f in listed:
        have = held.get(f["from"])
        if have and have["url"] == f["url"]:
            have["to"] = f["to"]
            continue
        try:
            rates, text = read_file(get(f["url"]), f["kind"])
        except AewrError as exc:
            problems.append(f"{f['url'].rsplit('/', 1)[1]}: {exc}")
            continue
        held[f["from"]] = {**f, "rates": rates}
        ranges.update({r["from"]: r["monthly"] for r in range_rates(text)})
        changed.append(f["from"])
        log(f"  read the rates from {f['from']}")
    ranges.update({r["from"]: r["monthly"] for r in range_rates(html.unescape(re.sub(r"<[^>]+>", " ", page)))})
    return {"periods": [held[k] for k in sorted(held)],
            "range": [{"from": k, "monthly": ranges[k]} for k in sorted(ranges)],
            "readOn": today_et().isoformat()}, changed


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="read and print, write nothing")
    args = ap.parse_args()
    started = time.time()

    page = fetch(PAGE).decode("utf-8", "replace")
    db = None
    stored: dict = {}
    if not args.dry_run:
        from lib_db import Database, read_doc  # noqa: E402

        db = Database()
        stored = read_doc(db, DOC) or {}
    problems: list[str] = []
    out, changed = build(page, stored, lambda url: fetch(url, referer=PAGE), problems)
    if args.dry_run:
        print(json.dumps(out, separators=(",", ":")))
        for p in problems:
            log(f"REFUSED: {p}")
        return 1 if problems else 0

    from lib_db import record_run, stamp_freshness, write_doc  # noqa: E402

    if changed or out["range"] != stored.get("range"):
        write_doc(db, DOC, out)
    if not problems:
        stamp_freshness(db, DATASET, as_of=out["periods"][-1]["from"], source=PAGE, cadence="Yearly",
                        note="DOL's H-2A wage rates by state", max_age_days=500)
    note = f"read {len(changed)} periods" if changed else "nothing new"
    if problems:
        note += "; refused: " + "; ".join(problems)
    landed = record_run(db, SCRIPT, status="failed" if problems else "ok", rows_written=len(changed), note=note,
                        started_at=started)
    for p in problems:
        log(f"REFUSED: {p}")
    return 1 if problems or not landed else 0


if __name__ == "__main__":
    sys.exit(main())

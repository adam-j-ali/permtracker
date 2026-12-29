#!/usr/bin/env python3
"""USCIS's two yearly H-1B reports to Congress, every year it lists, into perm_docs.

    python3 scripts/ingest_uscis_h1b_reports.py [--dry-run]

Finds the reports by their titles on USCIS's reports-and-studies page (an address is discovered there, never built),
reads them with lib_uscis_h1b_reports and writes perm_docs['uscis_h1b_annual']:
{petitions: [{fy, filed, approved, filedQ, approvedQ, url}], characteristics: [{fy, approved, country, age, education,
occupation, pay, url}], readOn}, each list oldest first. A petitions report holds five years, so the newest report
wins a year. A report already stored (the same address) isn't fetched again, so most days cost one page read. A new
report that doesn't read keeps the stored copy and the run ends red with the reason."""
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
from lib_uscis_h1b_reports import H1bReportError, parse_characteristics, parse_petitions  # noqa: E402

PAGE = "https://www.uscis.gov/tools/reports-and-studies"
HOST = "https://www.uscis.gov"
DOC = "uscis_h1b_annual"
DATASET = "uscis-h1b-annual"
SCRIPT = "ingest_uscis_h1b_reports.py"
GAP = 10  # uscis.gov's robots.txt asks for 10 seconds between requests
TITLES = {
    "petitions": re.compile(r"FY (\d{4}) Annual Report:? H-1B Petitions"),
    "characteristics": re.compile(r"Characteristics of Specialty Occupation Workers \(H-1B\): Fiscal Year (\d{4})"),
}
# Reports that don't read, and why. Their years come from other reports where one covers them.
NOT_READ = {
    "petitions": {**dict.fromkeys((2006, 2007, 2008, 2009, 2010, 2016), "a scan with no text"),
                  **dict.fromkeys((2017, 2018, 2019), "prints an FY2015 total its own quarters don't add to")},
    "characteristics": {**dict.fromkeys((2006, 2007, 2008, 2009, 2010, 2015, 2016), "a scan with no text"),
                        2004: "its education rows don't add to its total",
                        2005: "no all-occupations pay row"},
}


def reports_on(page: str) -> dict[str, dict[int, str]]:
    """{kind: {fiscal year: address}} for the two report series the page links."""
    out: dict[str, dict[int, str]] = {kind: {} for kind in TITLES}
    for m in re.finditer(r'href="([^"]+\.pdf)"[^>]*>((?:(?!</a>)[\s\S])*?)</a>', page):
        title = html.unescape(" ".join(re.sub(r"<[^>]+>", "", m.group(2)).split()))
        for kind, pattern in TITLES.items():
            found = pattern.match(title)
            if found:
                out[kind][int(found.group(1))] = m.group(1) if m.group(1).startswith("http") else HOST + m.group(1)
    return out


def text_of(pdf: bytes) -> str:
    import pdfplumber  # the server and the Mac both have it; the tests never reach here

    with pdfplumber.open(io.BytesIO(pdf)) as doc:
        return "\n\f".join(page.extract_text() or "" for page in doc.pages)


def build(found: dict[str, dict[int, str]], stored: dict, read, problems: list[str]) -> tuple[dict, list[str]]:
    """The document from the reports on the page and the one already stored. `read(url)` gives a report's text."""
    changed: list[str] = []
    petitions = {row["fy"]: row for row in stored.get("petitions", [])}
    described = {row["fy"]: row for row in stored.get("characteristics", [])}
    known = set(stored.get("files", []))
    for kind in TITLES:
        for fy, url in sorted(found[kind].items(), reverse=True):
            if fy in NOT_READ[kind] or url in known:
                continue
            try:
                if kind == "petitions":
                    for year, row in parse_petitions(read(url)).items():
                        # Newest report first, so a year keeps the newest figures.
                        if year not in petitions or petitions[year]["report"] < fy:
                            petitions[year] = {"fy": year, "filed": row["filed"]["total"],
                                               "approved": row["approved"]["total"], "filedQ": row["filed"]["q"],
                                               "approvedQ": row["approved"]["q"], "report": fy, "url": url}
                else:
                    described[fy] = {"fy": fy, **parse_characteristics(read(url), fy), "url": url}
            except H1bReportError as exc:
                problems.append(f"FY{fy} {kind}: {exc}")
                continue
            known.add(url)
            changed.append(f"{kind} {fy}")
            log(f"  read the FY{fy} {kind} report")
    return {"petitions": [petitions[y] for y in sorted(petitions)],
            "characteristics": [described[y] for y in sorted(described)],
            "files": sorted(known), "readOn": today_et().isoformat()}, changed


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="read and print, write nothing")
    args = ap.parse_args()
    started = time.time()

    found = reports_on(fetch(PAGE).decode("utf-8", "replace"))
    db = None
    stored: dict = {}
    if not args.dry_run:
        from lib_db import Database, read_doc  # noqa: E402

        db = Database()
        stored = read_doc(db, DOC) or {}
    problems = [f"no H-1B {kind} report on USCIS's reports page" for kind, got in found.items() if not got]

    def read(url: str) -> str:
        time.sleep(GAP)
        return text_of(fetch(url, referer=PAGE))

    out, changed = build(found, stored, read, problems)
    if args.dry_run:
        print(json.dumps(out, separators=(",", ":")))
        for p in problems:
            log(f"REFUSED: {p}")
        return 1 if problems else 0

    from lib_db import record_run, stamp_freshness, write_doc  # noqa: E402

    if changed:
        write_doc(db, DOC, out)
    if not problems:
        newest = max(row["fy"] for row in out["characteristics"])
        stamp_freshness(db, DATASET, as_of=f"{newest}-09-30", source=PAGE, cadence="Yearly",
                        note="USCIS's yearly H-1B reports to Congress", max_age_days=600)
    note = "; ".join(changed) if changed else "nothing new"
    if problems:
        note += "; refused: " + "; ".join(problems)
    landed = record_run(db, SCRIPT, status="failed" if problems else "ok", rows_written=len(changed), note=note,
                        started_at=started)
    for p in problems:
        log(f"REFUSED: {p}")
    return 1 if problems or not landed else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""USCIS's yearly report on Afghan and Iraqi special immigrants, every year it lists, into perm_docs.

    python3 scripts/ingest_uscis_siv.py [--dry-run]

Finds the reports by their titles on USCIS's reports-and-studies page and writes perm_docs['uscis_siv']:
{years: [{fy, iraqi: {...}, afghan: {...}, total: {...}, url}], readOn}, oldest first. Each holds the petitions
(Form I-360) filed, approved, denied, administratively closed and revoked for principal applicants; the reports to
FY2023 also give visas issued or status granted, principals and family members. A report already stored isn't fetched
again. One that doesn't read keeps the stored copy, and the run ends red with the reason."""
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

PAGE = "https://www.uscis.gov/tools/reports-and-studies"
HOST = "https://www.uscis.gov"
DOC = "uscis_siv"
DATASET = "uscis-siv"
SCRIPT = "ingest_uscis_siv.py"
GAP = 10  # uscis.gov's robots.txt asks for 10 seconds between requests
TITLE = re.compile(r"Afghan Iraqi Report FY(\d\d)")
# The petition table's rows, in the order every report prints them.
MEASURES = ("filed", "approved", "denied", "closed", "revoked")
NUM = r"(\d[\d,]*)"


class SivError(ValueError):
    """A report didn't read the way it must; the message says which."""


def _int(s: str) -> int:
    return int(s.replace(",", ""))


def parse(text: str) -> dict:
    """{iraqi, afghan, total} for one report. A petition row reads "Iraqis N/A Afghans N/A All"; the visas row, where
    the report has one, gives Iraqi principals and family, Afghan principals and family, and all."""
    rows = re.findall(rf"{NUM} N/A {NUM} N/A {NUM}\s*$", text, re.M)
    if len(rows) != len(MEASURES):
        raise SivError(f"{len(rows)} petition rows, not {len(MEASURES)}")
    out: dict[str, dict] = {"iraqi": {}, "afghan": {}, "total": {}}
    for measure, figures in zip(MEASURES, rows):
        for who, figure in zip(out, figures):
            out[who][measure] = _int(figure)
    visas = re.search(rf"^Visas Issued ?/ ?{NUM} {NUM} {NUM} {NUM} {NUM}\s*$", text, re.M)
    if visas:
        iraqi, iraqi_family, afghan, afghan_family, total = (_int(v) for v in visas.groups())
        # The FY2023 report's own total is 5 short of its parts; a gap past a rounding slip is a misread.
        if abs(iraqi + iraqi_family + afghan + afghan_family - total) > total * 0.001:
            raise SivError("the visas row doesn't add up")
        out["iraqi"] |= {"visas": iraqi, "familyVisas": iraqi_family}
        out["afghan"] |= {"visas": afghan, "familyVisas": afghan_family}
        out["total"] |= {"visas": iraqi + afghan, "familyVisas": iraqi_family + afghan_family}
    return out


def reports_on(page: str) -> dict[int, str]:
    """{fiscal year: address} for the reports the page links."""
    out: dict[int, str] = {}
    for m in re.finditer(r'href="([^"]+\.pdf)"[^>]*>((?:(?!</a>)[\s\S])*?)</a>', page):
        title = html.unescape(" ".join(re.sub(r"<[^>]+>", "", m.group(2)).split()))
        found = TITLE.match(title)
        if found:
            out[2000 + int(found.group(1))] = m.group(1) if m.group(1).startswith("http") else HOST + m.group(1)
    return out


def text_of(pdf: bytes) -> str:
    import pdfplumber  # the server and the Mac both have it; the tests never reach here

    with pdfplumber.open(io.BytesIO(pdf)) as doc:
        return "\n".join(page.extract_text() or "" for page in doc.pages)


def build(found: dict[int, str], stored: dict, read, problems: list[str]) -> tuple[dict, list[int]]:
    held = {row["fy"]: row for row in stored.get("years", [])}
    changed: list[int] = []
    for fy, url in sorted(found.items()):
        if held.get(fy, {}).get("url") == url:
            continue
        try:
            held[fy] = {"fy": fy, **parse(read(url)), "url": url}
        except SivError as exc:
            problems.append(f"FY{fy}: {exc}")
            continue
        changed.append(fy)
        log(f"  read the FY{fy} report")
    return {"years": [held[fy] for fy in sorted(held)], "readOn": today_et().isoformat()}, changed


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
    problems = [] if found else ["no Afghan and Iraqi report on USCIS's reports page"]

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
        stamp_freshness(db, DATASET, as_of=f"{out['years'][-1]['fy']}-09-30", source=PAGE, cadence="Yearly",
                        note="USCIS's yearly report on Afghan and Iraqi special immigrants", max_age_days=600)
    note = f"read FY{', FY'.join(map(str, changed))}" if changed else "nothing new"
    if problems:
        note += "; refused: " + "; ".join(problems)
    landed = record_run(db, SCRIPT, status="failed" if problems else "ok", rows_written=len(changed), note=note,
                        started_at=started)
    for p in problems:
        log(f"REFUSED: {p}")
    return 1 if problems or not landed else 0


if __name__ == "__main__":
    sys.exit(main())

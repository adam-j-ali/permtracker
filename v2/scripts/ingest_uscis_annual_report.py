#!/usr/bin/env python3
"""The figures USCIS's yearly statistical report gives that no quarterly file we read does, into perm_docs.

    python3 scripts/ingest_uscis_annual_report.py [--dry-run]

Two tables of the report's appendix: credible and reasonable fear screenings referred and completed (its asylum
office workbooks leave whole years out), and applications filed online. Everything else in the report is counts by
form, which the quarterly all-forms files give. Finds the reports by their titles on USCIS's reports-and-studies page
and writes perm_docs['uscis_annual_report']: {fear: [{fy, credibleReferred, credibleCompleted, reasonableReferred,
reasonableCompleted, report}], online: [{fy, forms, fees, total, report}], readOn}, oldest first. A report holds five
years, so the newest one wins a year. A report that doesn't read keeps the stored copy, and the run ends red."""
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
DOC = "uscis_annual_report"
DATASET = "uscis-annual-report"
SCRIPT = "ingest_uscis_annual_report.py"
GAP = 10  # uscis.gov's robots.txt asks for 10 seconds between requests
TITLE = re.compile(r"(20\d\d) USCIS Statistical Annual Report$")
FIRST_REPORT = 2020  # the reports before it are pictures or separate H-1B and L-1 files
NUM = r"\d[\d,]*"
FEAR = {"credible": r"(?:I-867, )?Credible Fear Screening", "reasonable": r"(?:I-899, )?Reasonable Fear Screening"}
# The FY2020 to FY2022 reports print no screenings table, only pictures, so only the online table is read from them.
NO_FEAR = (2020, 2021, 2022)


class ReportError(ValueError):
    """A report didn't read the way it must; the message says which."""


def _int(s: str) -> int:
    return int(s.replace(",", ""))


def parse_fear(text: str) -> dict[int, dict]:
    """{fiscal year: {credibleReferred, ...}} from the appendix table, whose column heads give the years."""
    out: dict[int, dict] = {}
    for kind, heading in FEAR.items():
        head = re.search(rf"^(?:Form )?{heading}s?\s*$", text, re.M)
        if not head:
            raise ReportError(f"no {kind} fear rows")
        years = re.findall(r"^Form Type ((?:FY 20\d\d ?)+)\s*$", text[: head.start()], re.M)
        if not years:
            raise ReportError("no column heads before the fear rows")
        fys = [int(y) for y in re.findall(r"20\d\d", years[-1])]
        rows = text[head.end():].lstrip("\n").split("\n")[:2]
        for name, row, pattern in zip(("Referred", "Completed"), rows, ("Referrals|Receipts", "Completions")):
            m = re.match(rf"(?:{pattern}) ((?:{NUM} ?){{{len(fys)}}})\s*$", row)
            if not m:
                raise ReportError(f"the {kind} {name.lower()} row doesn't hold {len(fys)} figures: {row!r}")
            for fy, figure in zip(fys, m.group(1).split()):
                out.setdefault(fy, {})[f"{kind}{name}"] = _int(figure)
    return out


def parse_online(text: str) -> dict[int, dict]:
    """{fiscal year: {forms, fees, total}} from the online filings table: forms and immigrant fees add to the total."""
    start = re.search(r"Total Online Filings\s*$", text, re.M)
    if not start:
        raise ReportError("no online filings table")
    out: dict[int, dict] = {}
    for m in re.finditer(rf"^FY (20\d\d) ({NUM}) ({NUM}) ({NUM})\s*$", text[start.end():], re.M):
        fy, forms, fees, total = int(m.group(1)), _int(m.group(2)), _int(m.group(3)), _int(m.group(4))
        if fy in out:
            break
        # The report rounds to the hundred; its FY2021 report swaps two cells, which this refuses.
        if abs(forms + fees - total) > 200:
            raise ReportError(f"FY{fy} online: {forms:,} and {fees:,} don't add to {total:,}")
        out[fy] = {"forms": forms, "fees": fees, "total": total}
    if not out:
        raise ReportError("the online filings table has no year rows")
    return out


def reports_on(page: str) -> dict[int, str]:
    """{fiscal year: address} for the annual reports the page links."""
    out: dict[int, str] = {}
    for m in re.finditer(r'href="([^"]+\.pdf)"[^>]*>((?:(?!</a>)[\s\S])*?)</a>', page):
        title = html.unescape(" ".join(re.sub(r"<[^>]+>", "", m.group(2)).split()))
        found = TITLE.match(title)
        if found and int(found.group(1)) >= FIRST_REPORT:
            out[int(found.group(1))] = m.group(1) if m.group(1).startswith("http") else HOST + m.group(1)
    return out


def text_of(pdf: bytes) -> str:
    import pdfplumber  # the server and the Mac both have it; the tests never reach here

    with pdfplumber.open(io.BytesIO(pdf)) as doc:
        return "\n".join(page.extract_text() or "" for page in doc.pages)


def build(found: dict[int, str], stored: dict, read, problems: list[str]) -> tuple[dict, list[int]]:
    tables = {"fear": {r["fy"]: r for r in stored.get("fear", [])}, "online": {r["fy"]: r for r in stored.get("online", [])}}
    known = set(stored.get("files", []))
    changed: list[int] = []
    for report, url in sorted(found.items(), reverse=True):
        if url in known:
            continue
        text = read(url)
        ok = True
        for name, parse in (("fear", parse_fear), ("online", parse_online)):
            if name == "fear" and report in NO_FEAR:
                continue
            try:
                got = parse(text)
            except ReportError as exc:
                if (name, report) != ("online", 2021):
                    problems.append(f"FY{report} report: {exc}")
                    ok = False
                continue
            for fy, row in got.items():
                if fy not in tables[name] or tables[name][fy]["report"] < report:
                    tables[name][fy] = {"fy": fy, **row, "report": report}
        if ok:
            known.add(url)
            changed.append(report)
            log(f"  read the FY{report} annual report")
    return {**{k: [v[fy] for fy in sorted(v)] for k, v in tables.items()},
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
    problems = [] if found else ["no annual statistical report on USCIS's reports page"]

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
        stamp_freshness(db, DATASET, as_of=f"{out['fear'][-1]['fy']}-09-30", source=PAGE, cadence="Yearly",
                        note="USCIS's yearly statistical report: fear screenings and online filing", max_age_days=600)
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

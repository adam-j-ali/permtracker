#!/usr/bin/env python3
"""How long a lawsuit asking a court to order the government to decide takes, and how it ends: totals only.

    python3 scripts/build_immigration_suit_times.py <cv17to26.sas7bdat> --through 2026-09-30
    python3 scripts/build_immigration_suit_times.py <file> --through 2026-09-30 --dry-run

The Federal Judicial Center's Integrated Database, "Civil Cases 10 Year File", holds every civil case the federal
district courts ended in ten court years, and every one still open on the last day. Its site is read in a browser, by
hand, once a year, and the file stays off this repository: it holds people's names, which this script never loads.

WHICH LAWSUITS. Nature of suit 465 ("Other Immigration Actions", the line immigration_suits.json counts), filed new in
the court (ORIGIN 1), citing 28 U.S.C. 1361, the law that lets a court order an officer to act. A lawsuit over a delay
that cites only the Administrative Procedure Act isn't here: the file can't tell it from one over a denial.

HOW LONG. From the day it was filed to the day it ended there. A lawsuit still open on the last day, or sent to another
court, has lasted at least that long and no more is known, so it counts among those still going until then (Kaplan-Meier)
and is never read as ended or left out. Leaving them out would make every recent year look quick.

HOW IT ENDED. The Center's codebook of October 25, 2023, field DISP. The file doesn't say why a person dropped a case,
nor whether an agency decided first.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
from collections.abc import Iterable
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402

PAGE = "https://www.fjc.gov/research/idb/civil-cases-filed-terminated-and-pending-sy-1988-present"
OUT = pathlib.Path(__file__).resolve().parent / "data" / "immigration_suit_times.json"
MARKS = (30, 60, 90, 120, 180, 270, 365)
# Only what's counted: the parties' names (PLT, DEF) are never read out of the file.
COLUMNS = ["DISTRICT", "OFFICE", "DOCKET", "ORIGIN", "NOS", "SECTION", "FILEDATE", "TERMDATE", "STATUSCD", "DISP"]
# DISP, by the codebook. 0 and 10 send the case to another court, so it hasn't ended.
SENT_ON = {0, 10}
ENDINGS = {"dropped": {12}, "settled": {13}, "dismissed": {2, 3, 14}, "judged": {4, 5, 6, 7, 8, 9, 15, 17}, "agency": {11}}


def court_year(d: date) -> int:
    """The year a court year (October to September) ends in."""
    return d.year + (d.month >= 10)


def share_ended(cases: Iterable[tuple[int, bool]], marks: Iterable[int] = MARKS) -> tuple[dict[int, float], int | None]:
    """({day: share ended by then}, the day half had ended) from (days, whether it ended then). None when under half did."""
    cases = sorted(cases)
    at_risk, still, steps, i = len(cases), 1.0, [], 0
    while i < len(cases):
        day, j, ended = cases[i][0], i, 0
        while j < len(cases) and cases[j][0] == day:
            ended += cases[j][1]
            j += 1
        still *= 1 - ended / at_risk
        steps.append((day, still))
        at_risk -= j - i
        i = j
    out = {m: round(1 - min((s for d, s in steps if d <= m), default=1.0), 4) for m in marks}
    return out, next((d for d, s in steps if s <= 0.5), None)


def ending_of(code: int | None) -> str:
    return next((k for k, codes in ENDINGS.items() if code in codes), "unsaid")


def year_row(year: int, suits: list[tuple[date, date | None, int | None]], through: date) -> dict:
    """One court year's totals from (filed, ended, DISP code)."""
    timed, endings = [], {}
    for filed, ended, code in suits:
        timed.append((((ended or through) - filed).days, ended is not None and code not in SENT_ON))
        if ended and code not in SENT_ON:
            k = ending_of(code)
            endings[k] = endings.get(k, 0) + 1
    shares, half = share_ended(timed)
    # A share past what the newest lawsuit of the year has had time for isn't known for the whole year.
    room = (through - max(f for f, _, _ in suits)).days
    return {"year": year, "suits": len(suits), "halfDays": half, "ended": {str(m): s for m, s in shares.items() if m <= room},
            "endings": dict(sorted(endings.items()))}


def read(path: str, through: date) -> dict[int, list[tuple[date, date | None, int | None]]]:
    import pandas as pd

    kept = []
    for chunk in pd.read_sas(path, chunksize=300_000, encoding="latin-1"):
        kept.append(chunk.loc[(chunk["NOS"] == 465) & (chunk["ORIGIN"] == 1), COLUMNS])
    x = pd.concat(kept).drop_duplicates(["DISTRICT", "OFFICE", "DOCKET", "FILEDATE"])
    x = x[x["SECTION"].fillna("").str.strip().eq("1361")]
    years: dict[int, list] = {}
    for filed, ended, status, disp in zip(x["FILEDATE"], x["TERMDATE"], x["STATUSCD"], x["DISP"]):
        filed = filed.date()
        over = None if status == "S" or pd.isna(ended) or ended.date() < filed else ended.date()
        years.setdefault(court_year(filed), []).append((filed, over, None if pd.isna(disp) else int(disp)))
    first = court_year(through) - 9
    return {y: rows for y, rows in sorted(years.items()) if first <= y <= court_year(through)}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("file")
    ap.add_argument("--through", required=True, type=date.fromisoformat, help="the last day the file covers")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    rows = [year_row(y, suits, a.through) for y, suits in read(a.file, a.through).items()]
    if len(rows) != 10 or min(r["suits"] for r in rows) < 100:
        raise SystemExit(f"expected ten court years of lawsuits, read {[(r['year'], r['suits']) for r in rows]}")
    doc = {"source": "Federal Judicial Center, Integrated Database, civil cases", "page": PAGE, "readOn": today_et().isoformat(),
           "through": a.through.isoformat(), "newest": rows[-1]["year"], "years": rows}
    if not a.dry_run:
        OUT.write_text(json.dumps(doc, indent=2) + "\n")
    print(json.dumps(doc, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

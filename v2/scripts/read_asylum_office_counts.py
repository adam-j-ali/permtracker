#!/usr/bin/env python3
"""USCIS's I-589 counts at each asylum office, up to the last month it published: `src/lib/asylumOfficeHistory.json`.

WHAT IT IS. USCIS's Asylum Division posted a workbook a fiscal year ("Asylum Division Monthly Statistics Report"):
applications received, finished, waiting and how they ended, by office and month. The newest ends December 31, 2024.
It's history, so the file is written once into the repository and nothing is loaded in a database.

WHAT'S KEPT. Cases waiting at each office on the last day of FY2022, of FY2023 and of the newest month, and the newest
workbook's own counts (its months from October on). USCIS lists no workbook for FY2024, so the months between are never
drawn or filled in.

A MONTH AHEAD IS A ZERO in these workbooks: the newest year's sheet prints 0 for every month after the last one. A zero
total is a month with no figures, never an empty office. A small count is printed "*" and stays None.

A SHEET IS REFUSED when its offices don't add up to its own Total row, an office is one we can't name, or its file's
name and its months disagree about the last day. Nothing is written then.

Usage:
    python3 scripts/read_asylum_office_counts.py           # read USCIS's page and workbooks, write the file
    python3 scripts/read_asylum_office_counts.py --check   # one page read: fails when USCIS has posted a newer workbook

Tests: python3 scripts/test_asylum_office_counts.py
"""
from __future__ import annotations

import argparse
import calendar
import html as htmllib
import io
import json
import re
import sys
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_uscis_quarterly import DATA_PAGE, next_page_link, on_uscis  # noqa: E402
from lib_days import today_et  # noqa: E402
from lib_gov_data import USCIS_CRAWL_DELAY_S, fetch, log  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "src/lib/asylumOfficeHistory.json"
#: How many pages of the listing a full read may follow (the FY2022 workbook was on the third, Dec 25 2026).
PAGE_CAP = 8
#: "asylumfiscalyear2025todatestats_241231.xlsx"; the FY2022 one has no day and covers its whole year.
NAME = re.compile(r"^asylumfiscalyear(20\d\d)todatestats(?:_(\d\d)(\d\d)(\d\d))?\.xlsx$", re.I)
LINK = re.compile(r'<a\b[^>]*\bhref="([^"]+\.(?:xlsx|csv|pdf))"[^>]*>(.*?)</a>', re.I | re.S)
TITLE = "asylum division monthly statistics report"
MONTHS = ("October", "November", "December", "January", "February", "March", "April", "May", "June", "July", "August",
          "September")
#: The workbook's name for an office, and the id src/lib/asylumOffices.ts gives it.
OFFICES = {"Arlington": "arlington", "Boston": "boston", "Chicago": "chicago", "Houston": "houston",
           "Los Angeles": "los-angeles", "Miami": "miami", "New Orleans": "new-orleans", "New York": "new-york",
           "Newark": "newark", "San Francisco": "san-francisco", "Tampa": "tampa"}
OUTCOMES = {"Grant": "granted", "Deny/Referral": "refused", "Admin Close/Dismissal": "closed"}


class Refusal(Exception):
    """The page or a workbook isn't what this reader knows; nothing is written."""


def month_end(fy: int, i: int) -> str:
    """The last day of a fiscal year's i-th month, October first."""
    year, month = (fy - 1, 10 + i) if i < 3 else (fy, i - 2)
    return f"{year}-{month:02d}-{calendar.monthrange(year, month)[1]}"


def listed(html: str, page: str) -> dict[str, tuple[str, int]]:
    """Every monthly workbook a listing page links: the last day it covers -> (address, fiscal year).

    A file under the report's own title whose name isn't one we know is refused: USCIS renamed it, and leaving it out
    would read as "nothing newer"."""
    found: dict[str, tuple[str, int]] = {}
    for href, text in LINK.findall(html):
        url = urllib.parse.urljoin(page, htmllib.unescape(href))
        name = urllib.parse.unquote(urllib.parse.urlparse(url).path.rsplit("/", 1)[-1])
        said = re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", text))).strip().lower()
        m = NAME.match(name)
        if not on_uscis(url) or (not m and not said.startswith(TITLE)):
            continue
        if not m:
            raise Refusal(f"a monthly asylum report has a name this reader doesn't know: {name}")
        fy = int(m[1])
        found[f"20{m[2]}-{m[3]}-{m[4]}" if m[2] else month_end(fy, 11)] = (url, fy)
    return found


def count(cell: object, where: str) -> int | None:
    if isinstance(cell, int) and not isinstance(cell, bool) and cell >= 0:
        return cell
    if isinstance(cell, float) and cell.is_integer() and cell >= 0:
        return int(cell)
    if isinstance(cell, str) and cell.strip() == "*":
        return None
    raise Refusal(f"{where}: not a count: {cell!r}")


def sheet_rows(workbook, kind: str) -> list[tuple[str, str | None, list[int | None]]]:
    """(office, outcome or None, its twelve months) for one sheet, the Total rows included."""
    sheets = [ws for ws in workbook.worksheets if ws.title.startswith(f"I-589_{kind}_")]
    if len(sheets) != 1:
        raise Refusal(f"{len(sheets)} sheets named I-589_{kind}")
    first: int | None = None
    out = []
    for row in sheets[0].iter_rows(values_only=True):
        head = [str(c).strip() if c is not None else "" for c in row]
        if first is None:
            if head[0] == "Office":
                first = 2 if len(head) > 1 and head[1] == "Case Outcome" else 1
                if tuple(head[first:first + 12]) != MONTHS:
                    raise Refusal(f"{kind}: the months aren't October to September: {head}")
            continue
        if not head[0]:
            continue
        if head[0] != "Total" and head[0] not in OFFICES:
            if head[0] == "Footnotes":
                break
            raise Refusal(f"{kind}: an office this reader can't name: {head[0]!r}")
        out.append((head[0], (head[1] or None) if first == 2 else None,
                    [count(c, f"{kind}, {head[0]}") for c in row[first:first + 12]]))
    if first is None:
        raise Refusal(f"{kind}: no header row")
    return out


def by_office(workbook, kind: str) -> dict[str, list[int]]:
    """Each office's twelve months, every office present and adding up to the sheet's Total."""
    rows = {name: months for name, _, months in sheet_rows(workbook, kind)}
    if set(rows) != set(OFFICES) | {"Total"}:
        raise Refusal(f"{kind}: offices missing: {sorted(set(OFFICES) - set(rows))}")
    for i, month in enumerate(MONTHS):
        cells = [rows[name][i] for name in OFFICES]
        if None in cells or sum(cells) != rows["Total"][i]:
            raise Refusal(f"{kind}, {month}: the offices don't add up to the Total row")
    return rows


def last_month(pending: dict[str, list[int]]) -> int:
    """The newest month with figures. Months after it are printed as zeros."""
    held = [i for i in range(12) if pending["Total"][i]]
    if not held or held != list(range(len(held))):
        raise Refusal("the months with figures don't run on from October")
    return held[-1]


def waiting(workbook, fy: int, end: str) -> dict[str, int]:
    """Cases waiting at each office, and in all, on the workbook's last day."""
    pending = by_office(workbook, "Pending")
    i = last_month(pending)
    if month_end(fy, i) != end:
        raise Refusal(f"the file's name says {end} and its months end {month_end(fy, i)}")
    return {name: months[i] for name, months in pending.items()}


def newest_counts(workbook) -> dict[str, dict[str, int | None]]:
    """Each office's applications received, finished and how they ended, over the newest workbook's months."""
    upto = last_month(by_office(workbook, "Pending")) + 1
    filed, finished = by_office(workbook, "Filing"), by_office(workbook, "Completion")
    out: dict[str, dict[str, int | None]] = {
        name: {"filed": sum(filed[name][:upto]), "finished": sum(finished[name][:upto])} for name in filed}
    for name, outcome, months in sheet_rows(workbook, "CaseOutcome"):
        # "Asylum Terminated" ends a grant already made; the Total row with no outcome is the finished count again.
        if outcome in OUTCOMES:
            cells = months[:upto]
            out[name][OUTCOMES[outcome]] = None if None in cells else sum(cells)
    for name, c in out.items():
        parts = [c.get(k) for k in OUTCOMES.values()]
        if None not in parts and sum(parts) != c["finished"]:
            raise Refusal(f"{name}: how its cases ended doesn't add up to the ones it finished")
    return out


def build(books: dict[str, tuple[object, int]], page: str, read_on: str, address: str) -> dict:
    """The stored file, from {last day: (workbook, fiscal year)} with the newest day last."""
    days = sorted(books)
    stock = {day: waiting(books[day][0], books[day][1], day) for day in days}
    counts = newest_counts(books[days[-1]][0])

    def place(name: str) -> dict:
        return {"waiting": {day: stock[day][name] for day in days},
                "quarter": {k: counts[name].get(k) for k in ("filed", "finished", *OUTCOMES.values())}}
    return {"page": page, "workbook": address, "readOn": read_on, "from": month_end(books[days[-1]][1], 0)[:8] + "01",
            "end": days[-1], "all": place("Total"), "offices": [{"id": OFFICES[n], **place(n)} for n in OFFICES]}


def get_page(url: str) -> str:
    return fetch(url, referer="https://www.uscis.gov/").decode("utf-8", "replace")


def check() -> int:
    """Whether USCIS's newest listing page has a workbook past the one we hold. The listing is newest first."""
    held = json.loads(OUT.read_text())["end"]
    page = get_page(DATA_PAGE)
    if not LINK.search(page):
        raise Refusal("the listing has no files on it")
    newer = sorted(day for day in listed(page, DATA_PAGE) if day > held)
    if newer:
        log(f"USCIS posted asylum counts by office up to {newer[-1]}; the page still says they end {held}. "
            "Run scripts/read_asylum_office_counts.py and read the I-589 page's words again.")
        return 1
    log(f"no workbook by asylum office past {held}")
    return 0


def read() -> int:
    import openpyxl
    found: dict[str, tuple[str, int]] = {}
    url: str | None = DATA_PAGE
    for n in range(PAGE_CAP):
        if n:
            time.sleep(USCIS_CRAWL_DELAY_S)
        html = get_page(url)
        found.update(listed(html, url))
        url = next_page_link(html, url)
        if url is None or min((fy for _, fy in found.values()), default=9999) <= 2022:
            break
    if len(found) < 2:
        raise Refusal(f"only {len(found)} monthly workbooks listed")
    books = {}
    for day, (address, fy) in sorted(found.items()):
        time.sleep(USCIS_CRAWL_DELAY_S)
        books[day] = (openpyxl.load_workbook(io.BytesIO(fetch(address, referer=DATA_PAGE)), data_only=True), fy)
    stored = build(books, DATA_PAGE.split("?")[0], today_et().isoformat(), found[max(found)][0])
    OUT.write_text(json.dumps(stored, indent=2) + "\n")
    log(f"{OUT.name}: {len(stored['offices'])} offices, {', '.join(sorted(found))}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="only see whether USCIS has posted a newer workbook")
    args = ap.parse_args()
    try:
        return check() if args.check else read()
    except Refusal as e:
        log(f"refused: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())

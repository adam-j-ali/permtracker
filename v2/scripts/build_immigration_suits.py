#!/usr/bin/env python3
"""Immigration suits filed in the federal district courts, by year, from the US Courts' own Table C-2.

    python3 scripts/build_immigration_suits.py             # read the courts' tables, rewrite the file
    python3 scripts/build_immigration_suits.py --dry-run   # print, write nothing

Table C-2 (civil cases commenced, by basis of jurisdiction and nature of suit) counts a court year, October to
September, and each year's table prints the year before beside it. The addresses come from the courts' own list of data
tables, never built. The newest table that prints a year is the one kept for it.

WHAT IT COUNTS. The line "Other Immigration Actions": every civil immigration suit that isn't a naturalization
application or a detained person's petition. Suits asking a court to end a delay are filed under it, beside suits over
denials and other decisions, and the courts count none of them apart. Two lines that look like the answer aren't:
"Mandamus and Other" sits under prisoner petitions, and "Habeas Corpus--Alien Detainee" is about detention. Table C-3,
by district, has no immigration column at all, so there is no count by district to give.

It runs by hand once a year, when the courts publish the September table. scripts/data/typed_figures.json holds the day
the morning check starts asking for the next one.
"""
from __future__ import annotations

import argparse
import html
import io
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402

SITE = "https://www.uscourts.gov"
LIST = f"{SITE}/statistics-reports/caseload-statistics-data-tables?tn=C-2&pn=All&m=All"
OUT = pathlib.Path(__file__).resolve().parent / "data" / "immigration_suits.json"
LINE = "other immigration actions"
_PAGE = re.compile(r'href="(/data-news/data-tables/(\d{4})/09/30/judicial-business/c-2)"')
_BOOK = re.compile(r'href="(/sites/default/files/[^"]*c0?2[^"]*\.xlsx)"', re.I)


def yearly_tables(listing: str) -> list[tuple[int, str, str]]:
    """(the year ending September 30, its page, its workbook) for each yearly table the list offers as a workbook."""
    pages = list(_PAGE.finditer(listing))
    out = {}
    for m in pages:
        # The workbook's link stands in the same row, before the next table's title.
        after = re.search(r'href="/data-news/data-tables/', listing[m.end():])
        row = listing[m.end():m.end() + after.start()] if after else listing[m.end():]
        book = _BOOK.search(row)
        if book:
            out[int(m[2])] = (int(m[2]), SITE + m[1], SITE + html.unescape(book[1]))
    return [out[y] for y in sorted(out)]


def read_table(rows: list[tuple]) -> dict[int, int]:
    """{year: suits} for the two years a table prints. Raises when the title, the years or the line isn't as expected."""
    title = next((str(c) for r in rows for c in r if isinstance(c, str) and "Table C-2" in c), "")
    if "September 30" not in title:
        raise ValueError(f"not a September Table C-2: {title[:120]!r}")
    years = None
    for r in rows:
        found = [int(m) for c in r if c is not None for m in re.findall(r"^\s*(20\d\d)(?:\.0)?\s*$", str(c))]
        if len(found) == 2 and found[1] == found[0] + 1:
            years = found
            break
    if not years:
        raise ValueError("the table's two years weren't found")
    for r in rows:
        cells = [c for c in r if c is not None and str(c).strip()]
        if cells and str(cells[0]).strip().lower().startswith(LINE):
            counts = [int(str(c).replace(",", "").split(".")[0]) for c in cells[1:3]]
            # The two years are the totals; the newest year's then splits into the US as plaintiff and as defendant.
            split = sum(int(str(c).replace(",", "").split(".")[0]) for c in cells[3:] if re.match(r"^[\d,.]+$", str(c).strip()))
            if split != counts[1]:
                raise ValueError(f"the newest year's parts add to {split}, not {counts[1]}")
            return dict(zip(years, counts))
    raise ValueError(f"no line {LINE!r}")


def merge(tables: list[tuple[str, dict[int, int]]]) -> list[dict]:
    """One row a year, from the newest table that prints it. `tables` run oldest first."""
    by_year: dict[int, dict] = {}
    for page, counts in tables:
        for year, n in counts.items():
            by_year[year] = {"year": year, "suits": n, "page": page}
    return [by_year[y] for y in sorted(by_year)]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    import openpyxl
    from lib_gov_data import fetch

    found = yearly_tables(fetch(LIST).decode("utf-8", "replace"))
    if not found:
        raise SystemExit("the courts' list offered no yearly Table C-2")
    read = []
    for year, page, book in found:
        ws = openpyxl.load_workbook(io.BytesIO(fetch(book)), read_only=True, data_only=True).worksheets[0]
        counts = read_table(list(ws.iter_rows(values_only=True)))
        if max(counts) != year:
            raise SystemExit(f"{page} prints {sorted(counts)}, not {year}")
        print(year, counts)
        read.append((page, counts))
    rows = merge(read)
    gaps = [y for y in range(rows[0]["year"], rows[-1]["year"]) if y not in {r["year"] for r in rows}]
    if gaps:
        raise SystemExit(f"no table for {gaps}")
    doc = {"source": "US Courts, Table C-2, civil cases commenced in the district courts", "readOn": today_et().isoformat(),
           "newest": rows[-1]["year"], "years": rows}
    if not a.dry_run:
        OUT.write_text(json.dumps(doc, indent=2) + "\n")
    print(json.dumps(doc, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

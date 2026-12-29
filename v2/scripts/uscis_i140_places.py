"""I-140 petitions by the beneficiary's state or country of birth and preference category, FY2022 and FY2023, from
USCIS's quarterly csv files. A file covers one quarter or the year to date, as its title says; each is its own period.
Read with --local only; each file's period is replaced whole.
"""

from __future__ import annotations

import re

from lib_gov_data import quarter_end
from lib_uscis_sheets import Listed, Parsed, Refusal, csv_rows, norm, strict_count

KIND = "i140_places"
TABLE = "uscis_i140_places"
COLUMNS = ["fy", "first_quarter", "last_quarter", "period_end", "measure", "place_kind", "place", "category", "count"]
REPLACE_BY = ("fy", "first_quarter", "last_quarter", "measure", "place_kind")
LATEST = "period_end"
DATASET = "uscis-i140-places"
SOURCE = "USCIS: I-140 receipts and approvals by beneficiary state and country of birth (uscis.gov)"
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    fy INTEGER NOT NULL, first_quarter INTEGER NOT NULL, last_quarter INTEGER NOT NULL, period_end TEXT NOT NULL,
    measure TEXT NOT NULL, place_kind TEXT NOT NULL, place TEXT NOT NULL, category TEXT NOT NULL, count INTEGER,
    source_file TEXT NOT NULL, PRIMARY KEY (fy, first_quarter, last_quarter, measure, place_kind, place, category))"""]

NAME_RE = re.compile(r"^I140_FY(?P<fy>\d\d)_Q(?P<q>[1-4])_(?:App|Rec)_(?:COB|State)\.csv$", re.I)
TITLE_RE = re.compile(r"^(Approvals|Receipts) by Beneficiary (State|Country of Birth)")
PERIOD_RE = re.compile(r"^Fiscal Year (\d{4}) \(Q([1-4])(?:-Q([1-4]))?\)")
# The preference categories by the code each heading prints, then the row's own total.
CATEGORIES = ("E11", "E12", "E13", "E21", "NIW", "E31", "E32", "EW3")
TOTAL = "Total"
# USCIS's own totals are now and then a few petitions from what they total (under 0.2% in FY2023 Q2); the places are
# what's kept, and a moved column can't pass, since each is found by the code its heading prints.
TOTAL_GAP = 0.002
ROW_GAP = 3


def identify(name: str) -> tuple[str, int, int] | None:
    got = NAME_RE.match(name)
    return (KIND, 2000 + int(got["fy"]), int(got["q"])) if got else None


def last_day(value: str) -> str:
    return value


def heading_columns(name: str, rows: list[dict[int, str]]) -> tuple[int, dict[int, str]]:
    for at, row in enumerate(rows):
        found = {col: code for col, cell in row.items() for code in CATEGORIES if f"({code})" in cell}
        total = [col for col, cell in row.items() if norm(cell) == TOTAL]
        if found and total:
            if sorted(found.values()) != sorted(CATEGORIES):
                raise Refusal(f"{name}: the headings name {sorted(found.values())}")
            return at, {**found, total[0]: TOTAL}
    raise Refusal(f"{name}: no row of category headings")


def parse(listed: Listed, blob: bytes) -> Parsed:
    name = listed.name
    rows = csv_rows(blob)
    title = next((m for r in rows if (m := TITLE_RE.match(norm(r.get(0))))), None)
    period = next((m for r in rows if (m := PERIOD_RE.match(norm(r.get(0))))), None)
    if not title or not period:
        raise Refusal(f"{name}: no title or fiscal year line")
    fy, first, last = int(period[1]), int(period[2]), int(period[3] or period[2])
    if (fy, last) != (listed.fy, listed.quarter):
        raise Refusal(f"{name}: the sheet says FY{fy} Q{last}")
    measure = "approved" if title[1] == "Approvals" else "received"
    kind = "state" if title[2] == "State" else "country"
    at, columns = heading_columns(name, rows)
    places: dict[str, dict[str, int]] = {}
    for row in rows[at + 1:]:
        place = norm(row.get(0))
        if place.startswith(("Notes", "Source")):
            break
        if not place or not any(norm(row.get(col)) for col in columns):
            continue
        figures = {code: 0 if norm(row.get(col)) == "-" else strict_count(norm(row.get(col)), f"{name} {place} {code}")
                   for col, code in columns.items()}
        room = max(ROW_GAP, int(TOTAL_GAP * figures[TOTAL]))
        if abs(sum(figures[c] for c in CATEGORIES) - figures[TOTAL]) > room:
            raise Refusal(f"{name}: {place}'s categories don't add to its total of {figures[TOTAL]:,}")
        if place in places:
            raise Refusal(f"{name}: {place} is listed twice")
        places[place] = figures
    total = places.pop(TOTAL, None)
    if total is None or len(places) < 40:
        raise Refusal(f"{name}: no total row, or only {len(places)} places")
    for code in (*CATEGORIES, TOTAL):
        held = sum(f[code] for f in places.values())
        if abs(held - total[code]) > max(ROW_GAP, int(TOTAL_GAP * total[code])):
            raise Refusal(f"{name}: {code} adds to {held:,} against a total of {total[code]:,}")
    p = Parsed(KIND, listed.fy, listed.quarter, name)
    p.rows = [{"fy": fy, "first_quarter": first, "last_quarter": last, "period_end": quarter_end(fy, last),
               "measure": measure, "place_kind": kind, "place": place, "category": code, "count": figures[code]}
              for place, figures in places.items() for code in CATEGORIES]
    return p

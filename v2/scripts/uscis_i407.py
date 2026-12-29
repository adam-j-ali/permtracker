"""Green cards given up (Form I-407) by the USCIS office that processed them, quarter by quarter from FY2017, from
USCIS's performance data files (csv, and pdf for the quarters with no csv). Read with --local only; each quarter
is replaced whole.
"""

from __future__ import annotations

import pathlib
import re

from lib_gov_data import quarter_end
from lib_uscis_sheets import Listed, Parsed, Refusal, csv_rows, norm, strict_count
from uscis_older import pdf_text

KIND = "i407_offices"
TABLE = "uscis_i407_offices"
COLUMNS = ["fy", "quarter", "quarter_end", "place", "office", "code", "processed"]
REPLACE_BY = ("fy", "quarter")
LATEST = "quarter_end"
DATASET = "uscis-i407-offices"
SOURCE = "USCIS: Form I-407 (green cards given up) processed by office (uscis.gov)"
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, place TEXT NOT NULL,
    office TEXT NOT NULL, code TEXT NOT NULL, processed INTEGER, source_file TEXT NOT NULL,
    PRIMARY KEY (fy, quarter, code, office))"""]
NAME_RE = re.compile(r"I-?407.*?fy(?P<fy>\d{4})_?q(?:tr|uarter)?(?P<q>[1-4])", re.I)
CODE_RE = re.compile(r"^[A-Z]{3}$")
PDF_OFFICE_RE = re.compile(r"^\s*(?P<office>\S.*?)\s{2,}(?P<code>[A-Z]{3})\s+(?P<figure>[\d,]+|-)\s*$")
PDF_TOTAL_RE = re.compile(r"^\s*total\s+(?P<figure>[\d,]+)\s*$", re.I)


def identify(name: str) -> tuple[str, int, int] | None:
    got = NAME_RE.search(name)
    return (KIND, int(got["fy"]), int(got["q"])) if got and name.lower().endswith((".csv", ".pdf")) else None


def last_day(value: str) -> str:
    return value


def csv_table(name: str, blob: bytes) -> tuple[int | None, list[tuple[str, str, str, int | None]]]:
    total, place, offices = None, "", []
    for row in csv_rows(blob):
        label, office, code = norm(row.get(0)), norm(row.get(1)), norm(row.get(2))
        figure = norm(row.get(3))
        if label == "Total" and total is None:
            total = strict_count(figure, f"{name} Total")
        elif CODE_RE.match(code):
            offices.append((place, office, code, strict_count(figure, f"{name} {code}", blank=True)))
        elif label and not office and not figure:
            place = label
    return total, offices


def pdf_table(name: str, text: str) -> tuple[int | None, list[tuple[str, str, str, int | None]]]:
    """The pdf prints a dash for none ("- Represents zero") and a country on its own line above its offices."""
    total, place, offices = None, "", []
    for line in text.splitlines():
        if got := PDF_TOTAL_RE.match(line):
            total = int(got["figure"].replace(",", ""))
        elif got := PDF_OFFICE_RE.match(line):
            figure = 0 if got["figure"] == "-" else int(got["figure"].replace(",", ""))
            offices.append((place, got["office"], got["code"], figure))
        elif total is not None and line.strip() and not line.strip().startswith(("-", "Note")):
            place = line.strip()
    return total, offices


def parse(listed: Listed, blob: bytes) -> Parsed:
    name = listed.name
    end = quarter_end(listed.fy, listed.quarter)
    p = Parsed(KIND, listed.fy, listed.quarter, name)
    total, offices = (pdf_table(name, pdf_text(pathlib.Path(listed.url))) if name.lower().endswith(".pdf")
                      else csv_table(name, blob))
    p.rows = [{"fy": listed.fy, "quarter": listed.quarter, "quarter_end": end, "place": place, "office": office,
               "code": code, "processed": figure} for place, office, code, figure in offices]
    if total is None or not p.rows:
        raise Refusal(f"{name}: no total or no offices")
    held = sum(r["processed"] or 0 for r in p.rows)
    if held != total:
        raise Refusal(f"{name}: the offices add to {held:,} against a total of {total:,}")
    return p

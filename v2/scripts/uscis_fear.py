"""Credible and reasonable fear screenings by asylum office and month, from the Asylum Division's workload pdfs
(FY2010 on) and its year-to-date workbooks (FY2022, FY2023 and to December 2024). Read with --local only. A month
several files print reads the same in each.
"""

from __future__ import annotations

import calendar
import pathlib
import re

from lib_uscis_sheets import MONTHS, Listed, Parsed, Refusal, norm, workbook_sheets
from uscis_asylum import OFFICES, month_of, number
from uscis_older import pdf_text

KIND = "fear_office_months"
TABLE = "uscis_fear_office_months"
MEASURES = ["received", "interviews", "decisions", "established", "not_established", "closed"]
COLUMNS = ["month", "screening", "office", *MEASURES]
REPLACE_BY = ("month", "screening")
LATEST = "month"
DATASET = "uscis-fear-office-months"
SOURCE = "USCIS Asylum Division: credible and reasonable fear workload by office and month (uscis.gov)"
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    month TEXT NOT NULL, screening TEXT NOT NULL, office TEXT NOT NULL,
    {", ".join(f"{m} INTEGER" for m in MEASURES)}, source_file TEXT NOT NULL,
    PRIMARY KEY (month, screening, office))"""]

NAME_RE = re.compile(r"(credible|reasonable|_cf_|cf_rf|_rf_|asylumfiscalyear.*todatestats)", re.I)
# The offices' codes as the pdfs head their columns.
CODES = {"ZAC": "Asylum Pre-Screening", "ZAR": "Arlington", "ZBO": "Boston", "ZCH": "Chicago", "ZHN": "Houston",
         "ZLA": "Los Angeles", "ZMI": "Miami", "ZNK": "Newark", "ZNY": "New York", "ZOL": "New Orleans",
         "ZSF": "San Francisco", "ZTA": "Tampa"}
TOTAL = "Totals"
DASHES = ("-", "\u2010", "\u2011", "\u2013")
ROWS = {"Case Receipts": "received", "Interviews Conducted": "interviews", "All Decisions": "decisions",
        "Fear Established (Y)": "established", "Fear Not Established (N)": "not_established", "Closings": "closed"}
SCREENINGS = ("Credible", "Reasonable")
# A page about part of the caseload (inland, ports of entry) isn't the whole, so it's left out.
PART_RE = re.compile(r"Inland|Port of Entry|POE|Family Facilit", re.I)
MONTH_RE = re.compile(r"\b([A-Z][A-Za-z]{2,8})\.? (20\d\d)\b(?:\s*\(FY ?(20\d\d)\))?")


def identify(name: str) -> tuple[str, int, int] | None:
    reads = NAME_RE.search(name) and name.lower().endswith((".pdf", ".xlsx"))
    return (KIND, 0, 0) if reads else None


def last_day(month: str) -> str:
    year, m = int(month[:4]), int(month[5:7])
    return f"{month}-{calendar.monthrange(year, m)[1]:02d}"


def full_month(word: str) -> str | None:
    return next((name for name in MONTHS if name.lower().startswith(word.lower()[:3])), None)


def block_months(line: str) -> list[str]:
    found = []
    for m in MONTH_RE.finditer(line):
        name = full_month(m[1])
        if name:
            # Where the fiscal year is printed beside the month it settles the year: a page has headed
            # February 2019 as "February 2018 (FY 2019)".
            year = m[2] if not m[3] else str(int(m[3]) - (1 if MONTHS[name] >= 10 else 0))
            found.append(month_of(name, year))
    return found


def parse_blocks(name: str, screening: str, months: list[str], header: str, lines: list[str], cells: dict) -> None:
    """One or two months side by side: each "Totals" column opens a month, and a figure sits under the office
    whose heading ends nearest to it."""
    anchors: list[tuple[int, str, str]] = []
    at = -1
    for token in re.finditer(r"\S+", header):
        if token[0] == TOTAL:
            at += 1
        if at >= 0 and (token[0] == TOTAL or token[0] in CODES):
            anchors.append((token.end(), months[at] if at < len(months) else "", token[0]))
    if at + 1 != len(months):
        raise Refusal(f"{name}: {len(months)} months head {at + 1} blocks")
    found: dict[str, dict[tuple[str, str], int]] = {}
    for line in lines:
        label = next((label for label in ROWS if line.strip().startswith(label)), None)
        if not label:
            continue
        start = line.index(label) + len(label)
        row = found[ROWS[label]] = {}
        tokens = list(re.finditer(r"\S+", line[start:]))
        for i, token in enumerate(tokens):
            end = start + token.end()
            # A full row is read in order: a wide page's figures drift from under their headings.
            _, month, office = anchors[i] if len(tokens) == len(anchors) else min(anchors, key=lambda a: abs(a[0] - end))
            if (month, office) in row:
                raise Refusal(f"{name}: {month} {label} has two figures under {office}")
            row[(month, office)] = 0 if token[0] in DASHES else number(token[0], f"{name} {month} {label}")
    if set(found) != set(ROWS.values()):
        raise Refusal(f"{name}: {months} has rows {sorted(found)}")
    for measure, row in found.items():
        for month in months:
            values = {office: v for (m, office), v in row.items() if m == month and office != TOTAL}
            total = row.get((month, TOTAL))
            held = sum(v for v in values.values() if v is not None)
            if total is not None and values and held != total:
                raise Refusal(f"{name}: {screening} {month} {measure} offices add to {held:,} against {total:,}")
            for office, value in values.items():
                cells.setdefault((month, screening, CODES[office]), {})[measure] = value


def parse_pdf(name: str, text: str) -> dict:
    cells: dict = {}
    screening, part = None, False
    # A table can start at the foot of one page and end on the next, so the pages are read as one.
    lines = [line for line in text.replace("\f", "\n").splitlines() if line.strip()]
    for i, line in enumerate(lines):
        if "Fear Workload" in line or "Fear Caseload" in line:
            screening = next((s.lower() for s in SCREENINGS if s in line), screening)
            part = bool(PART_RE.search(line))
        elif re.search(r"Total Caseload", line):
            part = False
        elif PART_RE.search(line) and "Caseload" in line:
            part = True
        if line.strip().startswith(TOTAL) and any(code in line for code in CODES) and screening and not part:
            above = next((block_months(x) for x in reversed(lines[max(0, i - 3):i]) if block_months(x)), None)
            if not above:
                raise Refusal(f"{name}: a table of offices has no month above it")
            parse_blocks(name, screening, above, line, lines[i + 1:i + 1 + len(ROWS)], cells)
    return cells


# The workbooks' sheets: what each row's case outcome, or the sheet itself, counts.
WORKBOOK_SHEETS = (("APSOScreening_ByOfc", None), ("CF_CaseOutcome_ByOfc", "credible"),
                   ("RF_CaseOutcome_ByOfc", "reasonable"))
OUTCOMES = {"Positive Determination": "established", "Negative Determination": "not_established",
            "Admin Closed": "closed"}


def sheet_rows(name: str, prefix: str, rows: list[dict[int, str]]):
    """(office, the row, month by column) for each office's line of a year-to-date sheet."""
    fy = next((int(m[1]) for r in rows for c in r.values() if (m := re.search(r"FY\s?(20\d\d)", c))), None)
    at = next((i for i, r in enumerate(rows) if norm(r.get(0)).startswith("Office")), None)
    if fy is None or at is None:
        raise Refusal(f"{name}: {prefix} has no year or office heading")
    months = {col: month_of(v, str(fy - 1 if MONTHS[v] >= 10 else fy))
              for col, cell in rows[at].items() if (v := norm(cell)) in MONTHS}
    if len(months) != 12:
        raise Refusal(f"{name}: {prefix} heads {len(months)} months")
    for row in rows[at + 1:]:
        office = norm(row.get(0)).rstrip(" 0123456789*")
        if office in OFFICES:
            yield office, row, months


def parse_workbook(name: str, blob: bytes) -> dict:
    cells: dict = {}
    sheets = workbook_sheets(blob)
    for prefix, screening in WORKBOOK_SHEETS:
        rows = next((r for title, r in sheets if title.startswith(prefix + "_")), None)
        if rows is None:
            raise Refusal(f"{name}: no {prefix} sheet")
        for office, row, months in sheet_rows(name, prefix, rows):
            if screening is None:
                which = norm(row.get(1)).split()[0].lower()
                measure = "received"
            else:
                which, measure = screening, OUTCOMES.get(norm(row.get(2)))
                if measure is None:
                    raise Refusal(f"{name}: {prefix} {office} has the outcome {norm(row.get(2))!r}")
            for col, month in months.items():
                value = number(norm(row.get(col)) or "0", f"{name} {prefix} {office} {month}")
                held = cells.setdefault((month, which, office), {})
                # An outcome is split by detail; a withheld part leaves the sum unknown.
                held[measure] = None if value is None or held.get(measure, 0) is None else held.get(measure, 0) + value
    return cells


def parse(listed: Listed, blob: bytes) -> Parsed:
    name = listed.name
    cells = (parse_workbook(name, blob) if name.lower().endswith(".xlsx")
             else parse_pdf(name, pdf_text(pathlib.Path(listed.url))))
    # Months still to come are printed as zeros or left empty: a month is real once something happened in it.
    real = {(month, screening) for (month, screening, _), held in cells.items() if any(held.values())}
    if not real:
        raise Refusal(f"{name}: no table of offices by month")
    p = Parsed(KIND, 0, 0, name)
    p.rows = [{"month": month, "screening": screening, "office": office,
               **{m: held.get(m) for m in MEASURES}}
              for (month, screening, office), held in sorted(cells.items()) if (month, screening) in real]
    return p

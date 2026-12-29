"""USCIS's affirmative asylum work by office and month (Form I-589), from the Asylum Division's monthly pdfs
(FY2010 to FY2019) and its year-to-date workbooks (FY2022, FY2023 and to December 2024). Nothing after that is
published by office. Read with --local only; each month is replaced whole.
"""

from __future__ import annotations

import calendar
import pathlib
import re

from lib_uscis_sheets import MONTHS, Listed, Parsed, Refusal, norm, workbook_sheets
from uscis_older import pdf_text

KIND = "asylum_office_months"
TABLE = "uscis_asylum_office_months"
MEASURES = [
    "received", "reopened", "interviews_scheduled", "interviews_conducted", "no_shows", "rescheduled_by_applicant",
    "rescheduled_by_uscis", "completed", "approved", "denied", "referred", "referred_late", "referred_uninterviewed",
    "dismissed", "closed_no_show", "revoked", "denied_or_referred", "closed_or_dismissed", "pending",
]
COLUMNS = ["month", "office", *MEASURES]
REPLACE_BY = ("month",)
LATEST = "month"
DATASET = "uscis-asylum-office-months"
SOURCE = "USCIS Asylum Division: affirmative asylum workload by office and month (uscis.gov)"
DDL = [f"""CREATE TABLE IF NOT EXISTS {TABLE} (
    month TEXT NOT NULL, office TEXT NOT NULL, {", ".join(f"{m} INTEGER" for m in MEASURES)},
    source_file TEXT NOT NULL, PRIMARY KEY (month, office))"""]

NAME_RE = re.compile(r"affirmative.?asylum|asylum.?(office.?workload|stats)|asylumfiscalyear.*todatestats|"
                     r"PEDAffirmativeAsylum", re.I)
OFFICES = ("Arlington", "Boston", "Chicago", "Houston", "Los Angeles", "Miami", "New Orleans", "New York", "Newark",
           "San Francisco", "Tampa")
TOTAL = "Total"
# Each monthly table: the words its page heads with, the words its column headings must show, and its columns in order.
PDF_TABLES = (
    ("APPLICATIONS FILED", ("Received", "Reopened"), ("filed", "received", "reopened")),
    ("INTERVIEWS CONDUCTED", ("Shows", "Rescheduled"),
     ("interviews_scheduled", "interviews_conducted", "no_shows", "rescheduled_by_applicant", "rescheduled_by_uscis")),
    ("CASES COMPLETED", ("Approved", "Denied", "Referred", "Deadline"),
     ("completed", "approved", "denied", "referred", "referred_late", "referred_uninterviewed", "dismissed",
      "closed_no_show", "revoked")),
    ("APPLICATIONS PENDING", ("Pending",), ("pending", "local_office", "circuit_ride")),
)
# From 2018 the completed table can run over a page: its last columns (two or three of them) follow, the offices
# unnamed and in order.
OVERFLOW_WIDTHS = (2, 3)
MONTH_RE = re.compile(rf"\b({'|'.join(MONTHS)})\s+(20\d\d)\b", re.I)
NUMBER_RE = re.compile(r"^-?[\d,]+$")
NOT_GIVEN = frozenset({"na", "NA", "N/A"})

# The workbooks' sheets, each read by the words of its own heading.
WORKBOOK_SHEETS = (("I-589_Filing", {None: "received"}), ("I-589_Completion", {None: "completed"}),
                   ("I-589_Pending", {None: "pending"}),
                   ("I-589_CaseOutcome", {"Grant": "approved", "Deny/Referral": "denied_or_referred",
                                          "Admin Close/Dismissal": "closed_or_dismissed"}),
                   ("I-589_InterviewOutcome", {"Applicant No Show": "no_shows"}))


def identify(name: str) -> tuple[str, int, int] | None:
    # The Syria files are a count of one nationality since 1993, with no offices.
    reads = NAME_RE.search(name) and "syria" not in name.lower() and name.lower().endswith((".pdf", ".xlsx"))
    return (KIND, 0, 0) if reads else None


def month_of(name: str, year: str) -> str:
    return f"{year}-{MONTHS[name.capitalize()]:02d}"


def last_day(month: str) -> str:
    year, m = int(month[:4]), int(month[5:7])
    return f"{month}-{calendar.monthrange(year, m)[1]:02d}"


def number(token: str, where: str) -> int | None:
    if token in NOT_GIVEN or token in ("*", "D"):
        return None
    if not NUMBER_RE.match(token):
        raise Refusal(f"{where}: {token!r} is not a count")
    return int(token.replace(",", ""))


def add(cells: dict, name: str, month: str, office: str, measure: str, value: int | None) -> None:
    held = cells.setdefault((month, office), {})
    if measure in held and held[measure] != value:
        raise Refusal(f"{name}: {office} {month} {measure} printed twice, {held[measure]} and {value}")
    held[measure] = value


def check_total(name: str, month: str, measure: str, values: list[int | None], total: int | None) -> None:
    """The offices add to the total the page prints; with a withheld cell they can only be under it."""
    if total is None:
        return
    held = sum(v for v in values if v is not None)
    if held != total and not (None in values and held <= total):
        raise Refusal(f"{name}: {month} {measure} offices add to {held:,} against a total of {total:,}")


def store_table(name: str, month: str, columns: tuple, rows: dict, cells: dict) -> None:
    for i, measure in enumerate(columns[:len(rows[TOTAL])]):
        offices = {o: v[i] for o, v in rows.items() if o != TOTAL}
        check_total(name, month, measure, list(offices.values()), rows[TOTAL][i])
        if measure in MEASURES:
            for office, value in offices.items():
                add(cells, name, month, office, measure, value)


def parse_overflow(name: str, page: str, wide: tuple[str, list[str], tuple], cells: dict) -> None:
    month, offices, columns = wide
    lines = [line.split() for line in page.splitlines()]
    lines = [t for t in lines if len(t) == len(columns) and all(NUMBER_RE.match(x) for x in t)]
    if len(lines) != len(offices):
        raise Refusal(f"{name}: {month} runs over with {len(lines)} rows for {len(offices)} offices")
    rows = {o: [number(x, f"{name} {month} {o}") for x in t] for o, t in zip(offices, lines)}
    store_table(name, month, columns, rows, cells)


def place(name: str, month: str, table: str, columns: tuple, found: dict) -> dict[str, list[int | None]]:
    """Each office's figures under the columns of the page's own Total row, by where they end on the line, so a cell
    left blank stays blank and doesn't shift the ones after it."""
    if TOTAL not in found:
        raise Refusal(f"{name}: {month} {table} has no total")
    anchors = [end for end, _ in found[TOTAL]]
    widths = {len(columns)}
    if columns[0] == "completed":
        widths.update(len(columns) - n for n in OVERFLOW_WIDTHS)
    # An office with no circuit rides leaves that column empty; the pending count leads either way.
    if table == "APPLICATIONS PENDING":
        return {o: [v[0][1]] if v else [None] for o, v in found.items()}
    if len(anchors) not in widths:
        raise Refusal(f"{name}: {month} {table} totals {len(anchors)} columns where {len(columns)} are headed")
    rows = {}
    for office, cells in found.items():
        row: list[int | None] = [None] * len(anchors)
        taken = set()
        for end, value in cells:
            i = min(range(len(anchors)), key=lambda n: abs(anchors[n] - end))
            if i in taken:
                raise Refusal(f"{name}: {month} {office} has two figures under one column")
            taken.add(i)
            row[i] = value
        rows[office] = row
    return rows


def parse_page(name: str, page: str, cells: dict) -> tuple[str, list[str], tuple] | bool:
    """False for a page with no office table; the month and office order where the table runs over to the next."""
    heading = " ".join(page.split())
    table = next((t for t in PDF_TABLES if t[0] in heading.upper()), None)
    if table is None or not re.search(r"^\s*Arlington\*?\s", page, re.M | re.I):
        return False
    _, words, columns = table
    missing = [w for w in words if w.lower() not in heading.lower()]
    month = MONTH_RE.search(heading)
    if missing or not month:
        raise Refusal(f"{name}: a table headed {table[0]!r} lacks {missing or 'its month'}")
    key = month_of(month[1], month[2])
    found: dict[str, list[tuple[int, int | None]]] = {}
    for line in page.splitlines():
        got = re.match(rf"^\s*({TOTAL}|{'|'.join(OFFICES)})\*?\s", line, re.I)
        if not got:
            continue
        office = got[1].title()
        if office in found:
            raise Refusal(f"{name}: {key} {office} is printed twice on one page")
        found[office] = [(t.end(), number(t[0].lstrip(","), f"{name} {key} {office}"))
                         for t in re.compile(r"\S+").finditer(line, got.end()) if not t[0].endswith("%")]
    rows = place(name, key, table[0], columns, found)
    if TOTAL not in rows or len(rows) < 8:
        raise Refusal(f"{name}: {key} {table[0]} has {len(rows)} rows")
    store_table(name, key, columns, rows, cells)
    rest = columns[len(rows[TOTAL]):] if columns[0] == "completed" else ()
    return (key, list(rows), rest) if rest else True


def parse_pdf(name: str, text: str) -> dict:
    cells: dict = {}
    found, wide = False, None
    for page in text.split("\f"):
        if wide and "REVOCATIONS" in page.upper() and "CLOSED" in page.upper():
            parse_overflow(name, page, wide, cells)
            wide = None
            continue
        got = parse_page(name, page, cells)
        found = found or bool(got)
        wide = got if isinstance(got, tuple) else wide
    if wide:
        raise Refusal(f"{name}: {wide[0]} completed cases run over and the rest isn't there")
    if not found:
        raise Refusal(f"{name}: no table by office")
    return cells


def parse_workbook(name: str, blob: bytes) -> dict:
    cells: dict = {}
    sheets = workbook_sheets(blob)
    for prefix, measures in WORKBOOK_SHEETS:
        sheet = next((rows for title, rows in sheets if title.startswith(prefix + "_")), None)
        if sheet is None:
            raise Refusal(f"{name}: no {prefix} sheet")
        read_sheet(name, prefix, sheet, measures, cells)
    # A year-to-date sheet prints the months still to come as zeros: only months with cases waiting are real.
    real = {month for (month, _), held in cells.items() if held.get("pending")}
    return {key: held for key, held in cells.items() if key[0] in real}


def read_sheet(name: str, prefix: str, rows: list[dict[int, str]], measures: dict, cells: dict) -> None:
    fy = next((int(m[1]) for r in rows for c in r.values() if (m := re.search(r"FY\s?(20\d\d)", c))), None)
    at = next((i for i, r in enumerate(rows) if norm(r.get(0)).startswith("Office")), None)
    if fy is None or at is None:
        raise Refusal(f"{name}: {prefix} has no year or office heading")
    header = {col: norm(v) for col, v in rows[at].items()}
    months = {col: month_of(v, str(fy - 1 if MONTHS[v] >= 10 else fy)) for col, v in header.items() if v in MONTHS}
    if len(months) != 12:
        raise Refusal(f"{name}: {prefix} heads {len(months)} months")
    breakdown = None if None in measures else 1
    for row in rows[at + 1:]:
        office = norm(row.get(0)).rstrip(" 0123456789*")
        measure = measures.get(None if breakdown is None else norm(row.get(breakdown)))
        if office not in (*OFFICES, TOTAL) or measure is None:
            continue
        for col, month in months.items():
            value = number(norm(row.get(col)) or "0", f"{name} {prefix} {office} {month}")
            if office != TOTAL:
                add(cells, name, month, office, measure, value)


def parse(listed: Listed, blob: bytes) -> Parsed:
    name = listed.name
    cells = parse_workbook(name, blob) if name.lower().endswith(".xlsx") else parse_pdf(
        name, pdf_text(pathlib.Path(listed.url)))
    p = Parsed(KIND, 0, 0, name)
    p.rows = [{"month": month, "office": office, **{m: held.get(m) for m in MEASURES}}
              for (month, office), held in sorted(cells.items())]
    if not p.rows:
        raise Refusal(f"{name}: no office rows")
    return p

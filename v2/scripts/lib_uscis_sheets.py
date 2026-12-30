"""The shapes and cell readers every USCIS sheet parser shares: the quarterly loader
(ingest_uscis_quarterly.py) and the older-layout readers it imports."""
from __future__ import annotations

import csv
import io
import re
import zipfile
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from lib_gov_data import iter_rows, read_shared_strings

MONTHS = {m: i + 1 for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July",
     "August", "September", "October", "November", "December"])}


# A form number: a letter prefix, a hyphen, exactly three digits, and at most
# one letter (I-129F, I-601A, I-956K, G-325A). Everything after that is a
# footnote marker USCIS typed into the cell.
FORM_RE = re.compile(r"^([A-Z]{1,2}-\d{3}[A-Z]?)(\d{1,2})?$")


# A prose label with a footnote glued on: "Legalization13", "Waivers21",
# "EOIR Adjustment22", "Professionals with Advanced Degrees (E21)2".
LABEL_GLUE_RE = re.compile(r"^(.*[A-Za-z)])(\d{1,2})$")


# The start day may be missing: the FY2026 Q4 I-907 file prints "July, 2026 -September 30, 2026" (a quarter starts on
# the 1st; the end, which the quarter check reads, is always written whole).
QUARTER_RANGE_RE = re.compile(
    r"^([A-Z][a-z]+)(?: (\d{1,2}))?, (\d{4})\s*-\s*([A-Z][a-z]+) (\d{1,2}), (\d{4})$")


# The office sheet's twenty measures, in column order after the code column:
# five groups (family, employment, humanitarian, other, all) of four.
OFFICE_GROUPS = ("fam", "emp", "hum", "oth", "all")


OFFICE_MEASURES = ("received", "approved", "denied", "pending")


OFFICE_COLUMNS = [f"{g}_{m}" for g in OFFICE_GROUPS for m in OFFICE_MEASURES]


# Each office file's column groups as printed (footnote stripped), in order.
# The fifth I-485 group is the all-categories total and carries no heading.
I485_GROUP_HEADINGS = (r"^Family", r"^Employment", r"^Humanitarian", r"^Other")


# The N-400 sheet: civilian ("Naturalization"), military, and both.
N400_GROUPS = ("civ", "mil", "all")


N400_COLUMNS = [f"{g}_{m}" for g in N400_GROUPS for m in OFFICE_MEASURES]


N400_GROUP_HEADINGS = (r"^Naturalization$", r"^Naturalization \(Military\)$", r"^Total$")


# The I-130 sheet: immediate relatives, every other relative (the preference categories), and both.
I130_GROUPS = ("imm", "oth", "all")


I130_COLUMNS = [f"{g}_{m}" for g in I130_GROUPS for m in OFFICE_MEASURES]


I130_GROUP_HEADINGS = (r"^Immediate Relative$", r"^All Other Relative$", r"^Total$")


# Each measure's heading under a group, footnote stripped.
OFFICE_MEASURE_HEADINGS = (r"^Applications Received$", r"^Approved$", r"^Denied$", r"^Pending$")


I130_MEASURE_HEADINGS = (r"^Petitions Received$", *OFFICE_MEASURE_HEADINGS[1:])


# A value USCIS withheld: D is "disclosure standards not met" (1 to 9), H the
# cell that would let one work a D out (named in the I-765 sheet's key).
WITHHELD = frozenset({"D", "H"})


class Refusal(SystemExit):
    """A parse that does not reconcile. Nothing is written; the run fails."""


@dataclass
class Listed:
    kind: str
    fy: int
    quarter: int
    name: str
    url: str

    @property
    def key(self) -> tuple[int, int]:
        return (self.fy, self.quarter)


@dataclass
class Parsed:
    kind: str
    fy: int
    quarter: int
    name: str
    quarter_start: str | None = None
    quarter_end: str | None = None
    as_of: str | None = None
    rows: list[dict] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    # Keys the file lists with every cell blank: named by USCIS, with no figures for the quarter. Not lost, so not drift.
    blank: set[str] = field(default_factory=set)
    # Counts and medians this file stored with a fraction and was read as its sheet shows them (see ROUNDED).
    rounded: tuple[int, int] = (0, 0)


# A count USCIS stores with a fraction is shown by its own sheet as a whole
# number. The FY2024 Q1 and Q3 workbooks (read from the Internet Archive on
# Oct 28 2026) split completions into approvals and denials by a ratio, so
# I-817's 59 completions are stored as 27.775671406003159 approved and
# 31.224328593996841 denied, in cells formatted `#,##0` that show 28 and 31.
# Such a count is read as the sheet shows it. A column shifted into the wrong
# place is the reconciliation's to catch (medians over 240 months, the I-485
# pending sum, any form's pending over the TOTAL row), and it does.
ROUNDED = {"counts": 0, "medians": 0}


def cell_int(v: object) -> int | None:
    """An integer cell, or None where USCIS withheld it.

    `N/A` is "not available" and `D` is "disclosure standards not met" (a
    count of 1 to 9); both are None, because 0 would be a claim. A bare `-`
    is the table key's "zero or rounds to 0.0" and IS zero.
    """
    if v is None:
        return None
    s = str(v).strip().replace(",", "")
    if s in ("", "N/A", "D", "n/a"):
        return None
    if s == "-":
        return 0
    try:
        f = float(s)
    except ValueError:
        return None
    if f != int(f):
        ROUNDED["counts"] += 1
        return int(Decimal(s).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return int(f)


def cell_float(v: object) -> float | None:
    """A months figure, or None for N/A. Footnote glue is refused loudly."""
    if v is None:
        return None
    s = str(v).strip()
    if s in ("", "N/A", "n/a", "-"):
        return None
    try:
        f = float(s)
    except ValueError:
        return None
    # The FY2024 workbooks store medians unrounded (8.5479357999999994) in cells
    # formatted `#,##0.0`, so the sheet shows 8.5. Four or more decimals is that
    # storage, never footnote glue (glue adds one digit: 9.16 is 9.1 and note 6).
    decimals = len(s.split(".", 1)[1]) if "." in s else 0
    if decimals >= 4:
        ROUNDED["medians"] += 1
        return float(Decimal(s).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    return f


def strip_footnote(label: str) -> str:
    """`I-6007` -> `I-600`, `Legalization13` -> `Legalization`, `I-129F` unchanged."""
    s = label.strip()
    m = FORM_RE.match(s)
    if m:
        return m.group(1)
    m = LABEL_GLUE_RE.match(s)
    if m:
        return m.group(1).strip()
    return s


def quarter_bounds(text: str) -> tuple[str, str] | None:
    """`April 1, 2026 - June 30, 2026` -> ('2026-04-01', '2026-06-30')."""
    m = QUARTER_RANGE_RE.match(text.strip())
    if not m:
        return None
    m1, d1, y1, m2, d2, y2 = m.groups()
    if m1 not in MONTHS or m2 not in MONTHS:
        return None
    return (f"{y1}-{MONTHS[m1]:02d}-{int(d1 or 1):02d}", f"{y2}-{MONTHS[m2]:02d}-{int(d2):02d}")


_COUNTS = ("received", "approved", "denied", "completed", "pending")


def drop_unreported_zeros(row: dict) -> dict:
    """An all-forms row without the dashes USCIS's own files show aren't zeros. The N-648 is filed by the thousand
    each quarter, so a row of nothing but dashes (FY2020 Q2 to Q4) is a form not counted; and a lone 0 waiting
    beside four figures that aren't available (the I-881, "data were unavailable") is one more of them."""
    held = [k for k in _COUNTS if row.get(k) is not None]
    nothing_counted = row["form"] == "N-648" and held and not any(row[k] for k in held)
    lone_pending = held == ["pending"] and row["pending"] == 0
    if not (nothing_counted or lone_pending):
        return row
    return {**row, **{f"{p}{k}": None for p in ("", "ytd_") for k in _COUNTS if not row.get(f"{p}{k}")}}


def norm(s: object) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()


def strict_count(v: object, where: str, *, blank: bool = False) -> int | None:
    """A count, None where USCIS withheld it (D, H) or printed N/A, and a refusal for anything else.

    `cell_int` reads unparseable text as None, which suits the older kinds'
    files; in the newer ones a word where a count belongs means a column moved,
    and that must stop the load. A blank is refused too unless `blank`.
    """
    s = "" if v is None else str(v).strip()
    if s in WITHHELD or s in ("N/A", "n/a"):
        return None
    if s == "":
        if blank:
            return None
        raise Refusal(f"{where}: a blank where a count belongs")
    n = cell_int(s)
    if n is None or n < 0:
        raise Refusal(f"{where}: {s!r} is not a count")
    return n


def withheld(v: object) -> bool:
    return str(v or "").strip() in WITHHELD


def heading(v: object) -> str:
    """A heading as printed, footnote marker and spare spaces removed."""
    return strip_footnote(norm(v))


def workbook_sheets(blob: bytes) -> list[tuple[str, list[dict[int, str]]]]:
    """Every sheet as (name, rows), rows being {column_index: text}."""
    z = zipfile.ZipFile(io.BytesIO(blob))
    shared = read_shared_strings(z)
    names = re.findall(r'<sheet [^>]*name="([^"]+)"',
                       z.read("xl/workbook.xml").decode("utf8", "ignore"))
    out: list[tuple[str, list[dict[int, str]]]] = []
    for i, name in enumerate(names, start=1):
        path = f"xl/worksheets/sheet{i}.xml"
        if path not in z.namelist():
            continue
        out.append((name.replace("&amp;", "&"), list(iter_rows(z, path, shared))))
    return out


def csv_rows(blob: bytes) -> list[dict[int, str]]:
    """A csv file in the workbook's row shape: {column_index: text}, empty cells left out.

    USCIS's csv files open with a byte-order mark, end lines with CRLF, quote
    numbers that carry commas ("1,410,371") and write a zero as ` -   `.
    """
    try:
        text = blob.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Files from before FY2022 are in Windows' encoding.
        text = blob.decode("cp1252", errors="replace")
    return [{i: v for i, v in enumerate(row) if v != ""}
            for row in csv.reader(io.StringIO(text, newline=""))]


def reconcile_offices(p: Parsed, columns: list[str] = OFFICE_COLUMNS, *, slack: int = 0,
                      unbounded: frozenset[str] | set[str] = frozenset(), over: float = 0.0) -> None:
    total = next((r for r in p.rows if r["code"] == "ALL"), None)
    if not total:
        raise Refusal(f"{p.name}: no Total row")
    offices = [r for r in p.rows if r["code"] != "ALL"]
    if len(offices) < 80:
        raise Refusal(f"{p.name}: only {len(offices)} office rows; expected 80 or more")
    states = {r["state"] for r in offices} - {"Service Center"}
    if len(states) < 45:
        raise Refusal(f"{p.name}: only {len(states)} states; expected 45 or more")
    codes = [r["code"] for r in offices]
    if len(set(codes)) != len(codes):
        raise Refusal(f"{p.name}: duplicate office codes")
    # The published Total is the reconciliation. Where USCIS suppressed a
    # cell the parts can only sum to LESS than the total (each D is 1 to 9),
    # so the check is exact when nothing is suppressed and a floor when
    # something is. Either way a shifted column or a dropped block fails.
    for col in columns:
        published = total[col]
        if published is None:
            continue
        parts = [r[col] for r in offices]
        held = sum(v for v in parts if v is not None)
        missing = sum(1 for v in parts if v is None)
        # `over` is the share by which the file's own Total may exceed its offices, where USCIS prints it that way.
        room = slack + int(over * published)
        if missing == 0 and not -slack <= published - held <= room:
            raise Refusal(f"{p.name}: {col} sums to {held:,} against a published {published:,}")
        # A column with a blank cell (some older files) can hide any number, so only the floor holds.
        if missing and not (held - slack <= published and (col in unbounded or published <= held + 9 * missing + room)):
            raise Refusal(f"{p.name}: {col} sums to {held:,} with {missing} suppressed "
                          f"cells against a published {published:,}")


def reconcile_parts(p: Parsed, parts: tuple[str, str], named: str) -> None:
    """Within each row, two groups make the total, measure by measure, wherever all three cells are printed."""
    for r in p.rows:
        for m in OFFICE_MEASURES:
            one, two, both = r[f"{parts[0]}_{m}"], r[f"{parts[1]}_{m}"], r[f"all_{m}"]
            if one is not None and two is not None and both is not None and one + two != both:
                raise Refusal(f"{p.name}: {r['code']} {m}: {named}, {one:,} and {two:,}, against a total of {both:,}")


def reconcile_n400(p: Parsed) -> None:
    """Civilian plus military makes the total (164 D cells in FY2026 Q3 leave the rest of each row to check).

    Held for every office in three quarters.
    """
    reconcile_parts(p, ("civ", "mil"), "civilian and military")

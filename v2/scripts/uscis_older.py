"""The older layouts of USCIS's quarterly files (FY2013 to FY2023), read only from a local folder
(ingest_uscis_quarterly.py --local). Each file is checked against its own totals, and what doesn't add
up is refused and named.

The office files (I-485, N-400, I-130) come as csv, and some quarters only as pdf. A csv prints each
office's three-letter code; a pdf prints only its name, so its code is the one USCIS's own csv files
give that name in that state, and an office they never name keeps a code of its own ("~" and its name).
"""
from __future__ import annotations

import datetime
import pathlib
import re
import shutil
import subprocess
from collections.abc import Iterator
from functools import lru_cache

from lib_gov_data import quarter_end
from lib_uscis_sheets import (
    I130_COLUMNS, I130_GROUP_HEADINGS, I130_MEASURE_HEADINGS, I485_GROUP_HEADINGS, MONTHS, N400_COLUMNS,
    N400_GROUP_HEADINGS, OFFICE_COLUMNS, OFFICE_MEASURE_HEADINGS, Listed, Parsed, Refusal, csv_rows, heading,
    norm, quarter_bounds, reconcile_offices, reconcile_parts, strict_count, strip_footnote, withheld,
    drop_unreported_zeros,
)

OFFICE_KINDS = {"n400": "n400_offices", "i485": "i485_offices", "i130": "i130_offices"}
MONTH_QUARTERS = {"dec": 1, "mar": 2, "jun": 3, "sep": 4}
NAME_RE = re.compile(
    r"^(?P<form>n400|i485|i130)_performance_?data_(?:fy(?P<fy>\d{4})[_-]?(?:qtr|q)(?P<q>[1-4])"
    r"|(?P<year>\d{4})-(?:(?P<month>dec|mar|jun|sep)|qtr(?P<yq>[1-4])))(?:_v[\d.]+)?\.(?:csv|pdf)$", re.I)

# Each kind's column groups as printed, in order, its columns and its measure headings.
LAYOUTS = {
    "i485_offices": ((*I485_GROUP_HEADINGS, r"^Total"), OFFICE_COLUMNS, OFFICE_MEASURE_HEADINGS),
    "n400_offices": (N400_GROUP_HEADINGS, N400_COLUMNS, OFFICE_MEASURE_HEADINGS),
    "i130_offices": (I130_GROUP_HEADINGS, I130_COLUMNS, I130_MEASURE_HEADINGS),
}
# The label the current files give the service centers, which the pages split on.
CENTER_STATE = {"i485_offices": "Service Center", "n400_offices": "Service Center",
                "i130_offices": "Service Center by State"}
# From FY2021 Q2 to FY2023 Q2 USCIS's I-130 Total is a little above its offices (2 to 214 petitions, under 0.1%) and the
# file prints no row for the difference: the offices are loaded and the Total kept as printed.
I130_OVER_YEARS = range(2021, 2024)
I130_TOTAL_OVER = 0.001
# How far the forms may add from USCIS's Total: some rows (immigrant visas State decides, court adjustments, fear
# screenings) sit outside it, and withheld cells are blank.
ALL_FORMS_SLACK = 0.01
PDF_DASHES = str.maketrans(dict.fromkeys("\u2010\u2011\u2012\u2013\u2212", "-"))
# A line that ends the table: the key, the source or a footnote.
ENDS_RE = re.compile(r"^(?:Table Key|Source|References?|Notes?\b|NOTE|D\s|'?-\s+Represents|\d+[ .])")
CODE_RE = re.compile(r"^[A-Z]{3}$")
SOURCE_RE = re.compile(r"\b(" + "|".join(MONTHS) + r") (\d{4})\s*$")


# "Quarterly_All_Forms_FY19Q3", "allformtypes_performancedata_fy2013-qtr1", "all_forms_performancedata_fy2016_qtr1".
ALL_FORMS_RE = re.compile(
    r"^(?:ecn_\d+_-_quarterly_-_)?(?:quarterly_)?all_?form_?(?:s|types)?(?:_performance_?data)?_fy(?P<fy>\d{2,4})"
    r"[_-]?(?:qtr|q)(?P<q>[1-4])(?:_final)?(?:_v[\d.]+)?\.(?:csv|pdf)$", re.I)


# Approved petitions waiting for a visa: "..._fy2022_Q1_Q2" is the count as of the second of those quarters' end.
AWAITING_RE = re.compile(
    r"^eb_i140_i360_i526_performance_?data_fy(?P<fy>\d{4})(?:_q[1-4])*_(?:qtr|q)(?P<q>[1-4])\.(?:csv|pdf)$", re.I)


# The current layouts under older names: TPS by country, and one awaiting-a-visa csv named by a short month.
TPS_RE = re.compile(r"^i821_(?:counts_by_quarter|radp)_fy(?P<fy>\d\d)_q(?P<q>[1-4])\.csv$", re.I)
FAMILY_DEC_RE = re.compile(r"^form_i130_awaiting_a_visa_availability_as_of_dec_(?P<year>\d{4})\.csv$", re.I)
# Kinds whose older files the loader's own parser reads, once the name says which quarter.
SAME_LAYOUT = frozenset({"tps", "family_awaiting"})


def named(name: str) -> tuple[str, int, int] | None:
    """(kind, fiscal year, quarter) from a file name in an older style, whatever its year."""
    if got := ALL_FORMS_RE.match(name):
        fy = int(got["fy"])
        return "all_forms", fy + 2000 if fy < 100 else fy, int(got["q"])
    if got := AWAITING_RE.match(name):
        return "eb_awaiting", int(got["fy"]), int(got["q"])
    if got := TPS_RE.match(name):
        return "tps", 2000 + int(got["fy"]), int(got["q"])
    if got := FAMILY_DEC_RE.match(name):
        return "family_awaiting", int(got["year"]) + 1, 1
    m = NAME_RE.match(name)
    if not m:
        return None
    kind = OFFICE_KINDS[m["form"].lower()]
    if m["fy"]:
        return kind, int(m["fy"]), int(m["q"])
    if m["yq"]:
        return kind, int(m["year"]), int(m["yq"])
    quarter = MONTH_QUARTERS[m["month"].lower()]
    return kind, int(m["year"]) + (quarter == 1), quarter


# The loader's own patterns read everything from FY2024 on.
LAST_OLDER_FY = 2023


# DACA's FY2022 and FY2023 tables, a csv each, and the reports from 2019 on that came as pdf; the loader takes the
# quarter from the day each prints.
DACA_ACTIVE_RE = re.compile(r"^(?:(?:demographics|demos|current_daca|active_daca)_.*\.csv|"
                            r"(?:approximate[ _])?active[ _]daca[ _](?:recipients|receipts).*\.pdf)$", re.I)
# A pdf page's table, by the words that head it, and the title the csv of the same table prints.
DACA_PDF_TITLES = (
    (r"Current DACA|Month/Year", "By Month of Current DACA Expiration"),
    (r"Country of Birth", "By Country of Birth"),
    (r"State or Territory", "By State or Territory"),
    (r"Core.Based", "By Core Based Statistical Area"),
    (r"^\s*(?:By )?(?:Gender|Sex)\s*$", "By Gender"),
    (r"Marital Status", "By Marital Status"),
    (r"^\s*(?:By )?Age\b", "By Age"),
)
# A page of another report closes the table before it.
DACA_PDF_OTHER_RE = re.compile(r"Renewals? Pending with|DACA Receipts|Receipts Since|DACA Pending", re.I)
DACA_PAIR_RE = re.compile(r"(\S.*?)\s{2,}(\d{1,3}(?:,\d{3})*|D)(?=\s|$)")


def daca_pdf_rows(text: str) -> list[dict[int, str]]:
    """The pdf's tables in the csv's row shape. A page without a heading carries its table on; a name and a count
    make a row, two to a line in the long tables, and an expiry month's first count is the people with DACA."""
    day = re.search(r"\bAs of ([A-Z][a-z]+)\.? (\d{1,2}), (\d{4})", text)
    tables: dict[str, list[dict[int, str]]] = {}
    title = None
    for page in text.split("\f"):
        head = [line for line in page.splitlines() if line.strip()][:8]
        if any(DACA_PDF_OTHER_RE.search(line) for line in head[:3]):
            title = None
            continue
        title = next((t for pattern, t in DACA_PDF_TITLES if any(re.search(pattern, line, re.I) for line in head[:5])),
                     title)
        if title is None:
            continue
        rows = tables.setdefault(title, [])
        for line in page.splitlines():
            if re.match(r"\s*(?:Notes?\b|Source|Reference|Table Key|\d\))", line, re.I):
                break
            if re.match(r"\s*(?:As of|By Age on|Count of)\b", line):
                continue
            pairs = DACA_PAIR_RE.findall(re.sub(r"(?i)\b(?:grand )?total(?: 1\b)?", "Total", line))
            pairs = [(label, figure) for label, figure in pairs if re.search(r"[A-Za-z]|\d\s*-\s*\d", label)
                     # The average, median and quartiles are printed as ranges or decimals here; left out.
                     and not re.search(r"Average|Median|Interquartile|Rounded|Country of Birth|State or Territory|Core.Based|Month of", label, re.I)]
            if title == "By Month of Current DACA Expiration":
                pairs = pairs[:1]
            rows.extend({0: label, 1: figure} for label, figure in pairs)
    # "Dec. 31" for December: the month's whole name is what the loader reads.
    month = day and next((name for name in MONTHS if name.startswith(day[1])), None)
    if not month or not tables:
        return []
    # A note can name a table the text doesn't hold (a heading with nothing under it): no rows, no table.
    return [row for title, rows in tables.items() if rows for row in
            ({0: "Count of Active DACA Recipients"}, {0: title}, {0: f"As of {month} {day[2]}, {day[3]}"}, {1: "Count (Rounded)"}, *rows)]


def identify(name: str) -> tuple[str, int, int] | None:
    """(kind, fiscal year, quarter) for an older file's name, or None."""
    if DACA_ACTIVE_RE.match(name):
        return ("daca_active", LAST_OLDER_FY, 1)
    got = named(name)
    return got if got and got[1] <= LAST_OLDER_FY else None


def check_dates(p: Parsed, texts) -> None:
    """The quarter is the filename's; a date range the file prints must end it, and its source line can't predate it."""
    end = quarter_end(p.fy, p.quarter)
    for text in texts:
        bounds = quarter_bounds(norm(text))
        if bounds:
            if bounds[1] != end:
                raise Refusal(f"{p.name}: its date range ends {bounds[1]}, not {end} as its name says")
            p.quarter_start, p.quarter_end = bounds
            return
        source = SOURCE_RE.search(norm(text))
        if source and (int(source[2]), MONTHS[source[1]]) < (int(end[:4]), int(end[5:7])):
            raise Refusal(f"{p.name}: compiled {source[1]} {source[2]}, before its quarter ends on {end}")
    p.quarter_end = end


def office_row(p: Parsed, row: dict, columns: list[str], values: list[str], unbounded: set[str]) -> None:
    """Fill one row's counts, or name the office as listed with no figures."""
    cells = [norm(v) for v in values]
    if not any(cells):
        p.blank.add(row["code"])
        return
    row["suppressed"] = sum(1 for v in cells if withheld(v))
    for col, v in zip(columns, cells):
        row[col] = strict_count(v, f"{p.name} {row['code']} {col}", blank=True)
        if v == "":
            unbounded.add(col)
    p.rows.append(row)


def total_row(p: Parsed, columns: list[str], values: list[str]) -> bool:
    """The Total row, printed once or again after the service centers. A second Total that differs heads another
    table (the offices abroad): False, and the reader stops there."""
    held = next((r for r in p.rows if r["code"] == "ALL"), None)
    counts = [strict_count(norm(v), f"{p.name} Total {c}") for c, v in zip(columns, values)]
    if held is None:
        p.rows.insert(0, {"state": "", "office": "Total", "code": "ALL", "suppressed": 0, **dict(zip(columns, counts))})
    elif [held[c] for c in columns] != counts:
        p.notes.append("a second table with its own Total (offices abroad) is left out")
        return False
    return True


def code_of(name: str, state: str, codes: dict[tuple[str, str], str], unmapped: set[str]) -> str:
    """The code USCIS's own csv files give this name in this state; an office they never name keeps its own."""
    code = codes.get((state, name.lower()))
    if code is None:
        unmapped.add(f"{name} ({state})")
        code = "~" + re.sub(r"[^a-z]+", "-", name.lower()).strip("-")
    return code


def state_named(label: str, kind: str) -> str:
    state = heading(label)
    return CENTER_STATE[kind] if state.startswith("Service Center") else state


def measure_row(rows: list[dict[int, str]], kind: str, name: str) -> tuple[int, int]:
    """(index of the row of measure headings, its first value column), the groups above it read in print order."""
    groups, columns, measures = LAYOUTS[kind]
    for i, r in enumerate(rows):
        first = next((c for c in sorted(r) if re.search(measures[0], heading(r[c]))), None)
        if first is None:
            continue
        for k in range(len(columns)):
            if not re.search(measures[k % 4], heading(r.get(first + k))):
                raise Refusal(f"{name}: column {first + k} is headed {heading(r.get(first + k))!r}, not {measures[k % 4]!r}")
        above: dict[int, str] = {}
        for row in reversed(rows[max(0, i - 4):i]):
            # The all-categories Total is sometimes printed a row higher than the other headings.
            above = {c: t for c, t in ((c, heading(v)) for c, v in row.items())
                     if any(re.search(g, t) for g in groups)} | above
            found: list[str] = []
            for c in sorted(above):
                if not found or found[-1] != above[c]:
                    found.append(above[c])
            if len(found) == len(groups) and all(re.search(g, t) for g, t in zip(groups, found)):
                return i, first
        raise Refusal(f"{name}: the column groups {groups} aren't above the measures")
    raise Refusal(f"{name}: no row of measure headings")


def parse_csv(p: Parsed, rows: list[dict[int, str]], columns: list[str], codes: dict[tuple[str, str], str],
              unbounded: set[str], unmapped: set[str]) -> None:
    if any(re.search(r"Fiscal Years?\b.*through", v, re.I | re.S) for r in rows[:5] for v in r.values()):
        raise Refusal(f"{p.name}: counts whole fiscal years and the year so far, not the quarter")
    header_at, first_value = measure_row(rows, p.kind, p.name)
    check_dates(p, (v for r in rows for v in r.values()))
    # One early file names Tampa "TAM" in the name column: codes are printed only where most rows carry one.
    numbered_rows = [r for r in rows[header_at + 1:] if any(norm(r.get(first_value + k)) for k in range(len(columns)))]
    printed_codes = 2 * sum(1 for r in numbered_rows if CODE_RE.match(norm(r.get(first_value - 1)))) > len(numbered_rows)
    name_columns = first_value - 1 if printed_codes else first_value
    state = ""
    for r in rows[header_at + 1:]:
        values = [r.get(first_value + k, "") for k in range(len(columns))]
        labels = [norm(r.get(c)) for c in range(name_columns) if norm(r.get(c))]
        code = norm(r.get(first_value - 1)) if printed_codes else ""
        label = labels[0] if labels else ""
        numbered = any(norm(v) for v in values)
        if not label or label.startswith("USCIS Field Office"):   # a page's heading, printed again
            continue
        # A state's own line, and an office with nothing but dashes and no code, carry no count.
        counted = any(norm(v) not in ("", "-") for v in values)
        if label.lower() in ("total", "grand total"):
            if not total_row(p, columns, values):
                break
        elif CODE_RE.match(code):
            office_row(p, {"state": state, "office": labels[-1], "code": code}, columns, values, unbounded)
        elif not numbered or (not counted and norm(r.get(0))):
            if ENDS_RE.match(label):
                break
            if not label.startswith("Field Office by"):
                state = state_named(label, p.kind)
        elif printed_codes and not counted:
            p.notes.append(f"{labels[-1]!r} has no code and no figures; left out")
        elif printed_codes:
            raise Refusal(f"{p.name}: figures in a row with no office code: {label!r}")
        else:
            office_row(p, {"state": state, "office": labels[-1], "code": code_of(labels[-1], state, codes, unmapped)},
                       columns, values, unbounded)


def pdf_text(path: pathlib.Path) -> str:
    """The pdf's words set out across the page (`pdftotext -layout`), which this Mac has; the server never reads these."""
    if not shutil.which("pdftotext"):
        raise Refusal(f"{path.name}: pdftotext isn't installed")
    return subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True, capture_output=True,
                          text=True).stdout


def parse_pdf(p: Parsed, text: str, columns: list[str], codes: dict[tuple[str, str], str],
              unbounded: set[str], unmapped: set[str]) -> None:
    n = len(columns)
    token = r"(?:[\d,]+|D|H|-)"
    row_re = re.compile(rf"^\s*(\S.*?)\s+((?:{token}\s+){{{n - 1}}}{token})\s*$")
    states = {state for state, _ in codes}
    text = text.translate(PDF_DASHES)
    check_dates(p, text.splitlines()[:40])
    state = ""
    for line in text.splitlines():
        if line.strip().startswith("International Field Office"):   # offices abroad, a table of their own
            break
        m = row_re.match(line)
        if not m:
            label = heading(line)
            if label.startswith("Service Center"):
                state = CENTER_STATE[p.kind]
            elif label in states:
                state = label
            continue
        name, values = norm(m[1]), m[2].split()
        if name.lower() in ("total", "grand total"):
            if not total_row(p, columns, values):
                break
            continue
        printed = re.match(r"^(.*?)\s+([A-Z]{3})$", name)   # later pdfs print the code after the name
        # "Dover AFB" ends in three capitals too: only a code USCIS's csv files use is read as one.
        if printed and printed[2] in codes.values():
            name, code = printed[1], printed[2]
            where = state
        else:
            # A pdf's state heading isn't always in its text: a name USCIS's csv files put in one state is that state's.
            named = {s for s, n in codes if n == name.lower()}
            where = next(iter(named)) if (state, name.lower()) not in codes and len(named) == 1 else state
            code = code_of(name, where, codes, unmapped)
        office_row(p, {"state": where, "office": name, "code": code}, columns, values, unbounded)


@lru_cache(maxsize=4)
def code_map(directory: pathlib.Path) -> dict[tuple[str, str], str]:
    """{(state, office name): code} from every older office csv in the folder; a name USCIS codes two ways is left out."""
    seen: dict[tuple[str, str], set[str]] = {}
    for path in sorted(directory.glob("*.csv")):
        got = identify(path.name)
        if not got or got[0] not in LAYOUTS:
            continue
        try:
            rows = csv_rows(path.read_bytes())
            header_at, first_value = measure_row(rows, got[0], path.name)
        except Refusal:
            continue
        state = ""
        for r in rows[header_at + 1:]:
            code = norm(r.get(first_value - 1))
            labels = [norm(r.get(c)) for c in range(first_value - 1) if norm(r.get(c))]
            if CODE_RE.match(code) and labels:
                seen.setdefault((state, labels[-1].lower()), set()).add(code)
            elif labels and not any(norm(r.get(first_value + k)) for k in range(4)):
                state = state_named(labels[0], got[0])
    return {key: next(iter(found)) for key, found in seen.items() if len(found) == 1}


def parse_offices_file(listed: Listed, path: pathlib.Path) -> Parsed:
    """One older office file, read and reconciled against its own Total row."""
    _, columns, _ = LAYOUTS[listed.kind]
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    unbounded: set[str] = set()
    unmapped: set[str] = set()
    codes = code_map(path.parent)
    if listed.name.lower().endswith(".pdf"):
        parse_pdf(p, pdf_text(path), columns, codes, unbounded, unmapped)
    else:
        parse_csv(p, csv_rows(path.read_bytes()), columns, codes, unbounded, unmapped)
    if unmapped:
        p.notes.append(f"no code in USCIS's csv files for {sorted(unmapped)}")
    if p.quarter_start is None:
        year, month = int(p.quarter_end[:4]), int(p.quarter_end[5:7])
        p.quarter_start = f"{year}-{month - 2:02d}-01"
    parts = {"n400_offices": ("civ", "mil"), "i130_offices": ("imm", "oth")}.get(listed.kind)
    # USCIS's own Total is now and then one off its offices (the current files too: ingest_uscis_quarterly.py).
    over = I130_TOTAL_OVER if listed.kind == "i130_offices" and listed.fy in I130_OVER_YEARS else 0.0
    reconcile_offices(p, columns, slack=1, unbounded=unbounded, over=over)
    if parts:
        reconcile_parts(p, parts, f"{parts[0]} and {parts[1]}")
    if unbounded:
        p.notes.append(f"blank cells USCIS left in {sorted(unbounded)}, kept empty")
    return p


# ---------------------------------------------------------------------------
# Every form, older layouts. FY2022 and FY2023 print the current layout, which the loader's own parser reads.
# ---------------------------------------------------------------------------

FORM_LABEL_RE = re.compile(r"^([A-Z]{1,2}-\d{2,3}[A-Zs]?(?:/(?:[A-Z]-)?\d{0,3}[A-Z]?)?)(\d{1,2})?\s+(.*)$")
FORM_ONLY_RE = re.compile(r"^(?:[A-Z]{1,2}-\d{2,3}[A-Z]?|Waivers|Legalization)$")
COUNT_CELL = r"(?:[\d,]+|D|NA|N/A|N|-)"
CATEGORIES = ("Humanitarian", "Citizenship and Nationality", "Lawful Permanent Residence", "Other")
ORDINALS = ("1st", "2nd", "3rd", "4th")
FIGURES = ("received", "approved", "denied", "pending")
FIGURE_HEADINGS = (r"^(?:Forms )?Received$", r"^Approved$", r"^Denied$", r"^Pending$")
MIN_FORM_ROWS = 45


def is_current_layout(rows: list[dict[int, str]]) -> bool:
    return any(norm(r.get(0)) == "Category and Form Number" for r in rows)


# FY2022 and FY2023 set footnote numbers off with a space ("N-400 17", "Waivers 22"); FY2021 Q4 names its quarter
# in words where later files print a date range.
SPACED_FOOTNOTE_RE = re.compile(r"^(\D.*?) \d{1,2}$|^([A-Z]{1,2}-\d{3}[A-Z]?) \d{1,2}$")
NAMED_QUARTER_RE = re.compile(r"^Fiscal Year (\d{4}), Quarter ([1-4])$")


def quarter_range(fy: int, quarter: int) -> str:
    end = quarter_end(fy, quarter)
    month = datetime.date.fromisoformat(end).strftime("%m")
    names = list(MONTHS)
    return f"{names[int(month) - 3]} 1, {end[:4]} - {names[int(month) - 1]} {int(end[8:])}, {end[:4]}"


def tidy_current_layout(rows: list[dict[int, str]], listed: Listed) -> list[dict[int, str]]:
    """FY2021 Q4 to FY2023 Q2, put the way the current files print: footnotes off the form, a date range, and no
    stray row of dashes under a category."""
    out = []
    for r in rows:
        first = norm(r.get(0))
        if (named := NAMED_QUARTER_RE.match(first)) and (int(named[1]), int(named[2])) == (listed.fy, listed.quarter):
            out.append({0: quarter_range(listed.fy, listed.quarter)})
            continue
        if first.startswith("TOTAL"):
            r = {**r, 0: "TOTAL"}
        elif not norm(r.get(1)) and first and all(norm(v) in ("", "-") for c, v in r.items() if c):
            r = {0: r[0]}
        elif first.startswith(OUTSIDE_TOTAL):
            continue
        elif got := SPACED_FOOTNOTE_RE.match(first):
            r = {**r, 0: got[1] or got[2]}
        out.append(r)
    return out


def check_quarter(p: Parsed) -> None:
    if p.quarter_end != quarter_end(p.fy, p.quarter):
        raise Refusal(f"{p.name}: the file's dates end {p.quarter_end}, not FY{p.fy} Q{p.quarter}")


def form_and_title(label: str) -> tuple[str, str]:
    """"I-485 Asylum Adjustments" -> ("I-485", "Asylum Adjustments"); a row with no form number is named by its first word."""
    if got := FORM_LABEL_RE.match(label):
        return got[1], got[3].strip()
    if label.split()[0].split("/")[0] in UNNUMBERED:
        return heading(label.split()[0]), label
    raise Refusal(f"a row with no form number: {label!r}")


# The rows of the table that aren't a numbered form. Immigrant visas and court adjustments are listed under
# "Supplemental Processing", outside USCIS's Total, and aren't USCIS forms: they're not stored.
UNNUMBERED = ("Waivers", "Legalization", "Other")
OUTSIDE_TOTAL = ("DS-230", "EOIR")


def form_row(p: Parsed, form: str, title: str, category: str, figures: dict[str, int | None]) -> None:
    # A pdf's footnote mark can land at the head of a title, or repeat a row that has no form number.
    title = form if form in ("Waivers", "Legalization") else re.sub(r"^\d{1,2} ", "", title)
    p.rows.append(drop_unreported_zeros({"form": form, "title": title, "category": category, "completed": None, "median_months": None,
                                         **{f"ytd_{m}": None for m in (*FIGURES, "completed")}, **{m: None for m in FIGURES}, **figures}))


def count_of(value: str, where: str) -> int | None:
    text = norm(value)
    return None if text in ("N", "NA") else strict_count(text, where, blank=True)


def quarter_block(p: Parsed, rows: list[dict[int, str]]) -> tuple[int, int, int]:
    """(row of measure headings, first column of this quarter's four, first column of the fiscal year to date). Some files
    print a first page's headings and then the whole table again: the last set of headings is the table."""
    headers = [i for i, r in enumerate(rows)
               if sum(1 for v in r.values() if re.search(FIGURE_HEADINGS[0], heading(v))) >= 2]
    if not headers:
        raise Refusal(f"{p.name}: no row of measure headings")
    header = rows[headers[-1]]
    received = [c for c in sorted(header) if re.search(FIGURE_HEADINGS[0], heading(header[c]))]
    if len(received) <= p.quarter:
        raise Refusal(f"{p.name}: {len(received)} blocks of figures; quarter {p.quarter} and a year to date need more")
    first, ytd = received[p.quarter - 1], received[-1]
    for start in (first, ytd):
        for k, want in enumerate(FIGURE_HEADINGS):
            if start == ytd and k >= 2 and not header.get(start + k):
                continue
            if not re.search(want, heading(header.get(start + k))):
                raise Refusal(f"{p.name}: column {start + k} is headed {heading(header.get(start + k))!r}, not {want!r}")
    return headers[-1], first, ytd


def quarterly_table(p: Parsed, rows: list[dict[int, str]]) -> None:
    """The layout of FY2014 to FY2021: a block of four figures for each quarter so far, then the year to date."""
    header_at, first, ytd = quarter_block(p, rows)
    category = ""
    for r in rows[header_at + 1:]:
        head, form, title = norm(r.get(0)), norm(r.get(1)), norm(r.get(2))
        if head.upper().startswith("TOTAL"):
            form, title, cat = "TOTAL", "All forms", ""
        elif form.startswith(OUTSIDE_TOTAL):
            continue
        elif form:
            form, cat = strip_footnote(SPACED_FOOTNOTE_RE.sub(r"\1\2", form)), category
        elif head:
            if ENDS_RE.match(head) or head.startswith(("D ", "N ", "-")):
                break
            category = strip_footnote(head)
            continue
        else:
            continue
        figures = {m: count_of(r.get(first + k, ""), f"{p.name} {form} {m}") for k, m in enumerate(FIGURES)}
        figures |= {f"ytd_{m}": count_of(r.get(ytd + k, ""), f"{p.name} {form} ytd {m}") for k, m in enumerate(FIGURES)}
        form_row(p, form, title, cat, figures)


def monthly_table(p: Parsed, rows: list[dict[int, str]]) -> None:
    """The layout of FY2013 and early FY2014: receipts and approvals by month, then the quarter's and the year's."""
    at = next((i for i, r in enumerate(rows) if norm(r.get(0)) == "Form Name"), None)
    if at is None:
        raise Refusal(f"{p.name}: no 'Form Name' heading")
    want = f"{ORDINALS[p.quarter - 1]} Quarter Total"
    quarter = next((c for c in sorted(rows[at]) if norm(rows[at][c]) == want), None)
    year = next((c for c in sorted(rows[at]) if norm(rows[at][c]).endswith("To-Date")), None)
    sub = rows[at + 1]
    if quarter is None or year is None or [norm(sub.get(c + k)) for c in (quarter, year) for k in (0, 1)] != [
            "Receipts", "Approvals"] * 2:
        raise Refusal(f"{p.name}: no {want!r} and year to date of receipts and approvals")
    for r in rows[at + 2:]:
        label = norm(r.get(0))
        if not label:
            continue
        values = {c: count_of(r.get(c, ""), f"{p.name} {label}") for c in sorted(rows[at]) + [year + 1] if c}
        months = [values.get(c) for c in range(quarter - 6, quarter)]
        total = [values.get(quarter), values.get(quarter + 1)]
        for k, month_total in enumerate(total):
            parts = months[k::2]
            if None not in (*parts, month_total) and sum(parts) != month_total:
                raise Refusal(f"{p.name}: {label}: the months add to {sum(parts):,}, not {month_total:,}")
        figures = {"received": total[0], "approved": total[1], "ytd_received": values.get(year),
                   "ytd_approved": values.get(year + 1)}
        if label == "All Forms Total":
            form_row(p, "TOTAL", "All forms", "", figures)
            break
        if label.startswith(OUTSIDE_TOTAL):
            continue
        form, title = form_and_title(label)
        form_row(p, form, title, "", figures)


def pdf_lines(text: str, cell: str, is_row) -> Iterator[tuple[str, list[str], str]]:
    """(label, figures, category) for each form's line of an all-forms pdf. A form with a footnote mark can be printed
    over three lines: its number, the mark, then its title and figures."""
    row_re = re.compile(rf"^\s*(\S.*?)\s+((?:{cell}\s+)*{cell})\s*$")
    category, held = "", ""
    for line in text.translate(PDF_DASHES).splitlines():
        got = row_re.match(line)
        values = got[2].split() if got else []
        label = norm(got[1]) if got else norm(line)
        if label.endswith(("Based", "Permanent Residence")) or not is_row(values):
            if label.endswith("Based") or label in CATEGORIES:
                category = label
            elif FORM_ONLY_RE.match(label):
                held = label
            continue
        if held and not FORM_LABEL_RE.match(label):
            label = f"{held} {label}"
        held = ""
        if not label.startswith(OUTSIDE_TOTAL):
            yield label, values, category


def pdf_names(label: str, category: str) -> tuple[str, str, str]:
    if label.upper().startswith("TOTAL"):
        return "TOTAL", "All forms", ""
    return *form_and_title(label), category


def pdf_table(p: Parsed, text: str) -> None:
    """FY2019 and FY2020: each form's four figures for each quarter so far, then the year to date."""
    if "Form Name" in text:
        raise Refusal(f"{p.name}: the monthly layout is read from its csv only")
    for label, values, category in pdf_lines(text, COUNT_CELL, lambda v: len(v) >= 4 * p.quarter):
        form, title, cat = pdf_names(label, category)
        figures = {m: count_of(v, f"{p.name} {form} {m}") for m, v in zip(FIGURES, values[4 * (p.quarter - 1):])}
        figures |= {f"ytd_{m}": count_of(v, f"{p.name} {form} ytd {m}")
                    for m, v in zip(FIGURES, values[4 * p.quarter:4 * p.quarter + 4])}
        form_row(p, form, title, cat, figures)


def pdf_quarter_table(p: Parsed, text: str) -> None:
    """FY2021 Q1 to Q3: the current layout as a pdf, one quarter with its completions and processing time, then the
    year to date (Q1 prints none: the quarter is the year). A processing time shared by two rows is printed between
    them, so those two have none."""
    counts = (*FIGURES[:3], "completed", "pending")
    shapes = (5, 6, 10, 11) if p.quarter == 1 else (10, 11)
    for label, values, category in pdf_lines(text, rf"(?:{COUNT_CELL}|\d+\.\d)", lambda v: len(v) in shapes):
        form, title, cat = pdf_names(label, category)
        median = values.pop(5) if len(values) in (6, 11) else "N/A"
        if len(values) == 5:
            values += values
        figures = {f"{prefix}{m}": count_of(v, f"{p.name} {form} {prefix}{m}")
                   for prefix, block in (("", values[:5]), ("ytd_", values[5:])) for m, v in zip(counts, block)}
        figures["median_months"] = None if median in ("N/A", "NA", "D", "-") else float(median) or None
        form_row(p, form, title, cat, figures)


def reconcile_forms(p: Parsed) -> None:
    """Each form's row once, the forms people ask after present, and no form larger than the Total USCIS prints."""
    total = next((r for r in p.rows if r["form"] == "TOTAL"), None)
    if total is None or total["received"] is None:
        raise Refusal(f"{p.name}: no Total row with this quarter's figures")
    if len(p.rows) < MIN_FORM_ROWS:
        raise Refusal(f"{p.name}: only {len(p.rows)} form rows; expected {MIN_FORM_ROWS} or more")
    keys = [(r["form"], r["title"]) for r in p.rows]
    if dupes := sorted({k for k in keys if keys.count(k) > 1}):
        raise Refusal(f"{p.name}: duplicate form/title keys {dupes[:3]}")
    for must in ("I-140", "I-485", "I-765", "I-131", "N-400"):
        if not any(r["form"] == must for r in p.rows):
            raise Refusal(f"{p.name}: {must} missing")
    for m in FIGURES:
        if total[m] is None:
            continue
        held = sum(r[m] or 0 for r in p.rows if r["form"] != "TOTAL")
        if abs(held - total[m]) > ALL_FORMS_SLACK * total[m]:
            raise Refusal(f"{p.name}: forms add to {held:,} {m} against a Total of {total[m]:,}")


def parse_all_forms_file(listed: Listed, path: pathlib.Path, rows: list[dict[int, str]] | None) -> Parsed:
    """One older all-forms file (`rows` for a csv, None for a pdf)."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    p.quarter_end = quarter_end(p.fy, p.quarter)
    year, month = int(p.quarter_end[:4]), int(p.quarter_end[5:7])
    p.quarter_start = f"{year}-{month - 2:02d}-01"
    if rows is None:
        text = pdf_text(path)
        (pdf_quarter_table if re.search(r"Completed\s+Processing", text) else pdf_table)(p, text)
    elif any(norm(r.get(0)) == "Form Name" for r in rows):
        monthly_table(p, rows)
    else:
        quarterly_table(p, rows)
    reconcile_forms(p)
    return p


def tidy_awaiting(rows: list[dict[int, str]], listed: Listed) -> list[dict[int, str]]:
    """The older awaiting-a-visa csv, headed the way the current sheet is: its country column has no heading and its
    total row is "Total"."""
    end = quarter_end(listed.fy, listed.quarter)
    month = list(MONTHS)[int(end[5:7]) - 1]
    if not any(norm(r.get(0)) == f"As of {month} {end[:4]}" for r in rows):
        raise Refusal(f"{listed.name}: no 'As of {month} {end[:4]}' line, the end of its quarter")
    out = []
    for r in rows:
        if norm(r.get(1)).startswith("1st"):
            # "Grand Total" is printed one heading row up.
            above = {c: "Total" for c, v in out[-1].items() if norm(v) == "Grand Total"} if out else {}
            r = {**above, **r, 0: "Country"}
        elif norm(r.get(0)) == "Total":
            r = {**r, 0: "TOTAL"}
        out.append(r)
    return fold_into_rest(fold_fifth(out, listed.name), listed.name)


def fold_fifth(rows: list[dict[int, str]], name: str) -> list[dict[int, str]]:
    """Early FY2022 sheets split the 5th preference by regional centre; every other printing heads it once."""
    at = next((i for i, r in enumerate(rows) if norm(r.get(0)) == "Country"), None)
    fifths = [c for c, v in rows[at].items() if norm(v).startswith("5th") and "Regional Center" in norm(v)] \
        if at is not None else []
    if len(fifths) != 2:
        return rows
    keep, extra = fifths
    out = rows[:at] + [{c: "5th" if c == keep else v for c, v in rows[at].items() if c != extra}]
    for r in rows[at + 1:]:
        if norm(r.get(keep)):
            r = {**r, keep: str(sum(strict_count(norm(r.get(c)), name) for c in fifths))}
        out.append({c: v for c, v in r.items() if c != extra})
    return out


# The sheets before FY2024 list these apart from "Rest of the World"; the current ones count them inside it.
FOLDED_COUNTRIES = ("El Salvador", "Guatemala", "Honduras")


def fold_into_rest(rows: list[dict[int, str]], name: str) -> list[dict[int, str]]:
    apart = [r for r in rows if norm(r.get(0)) in FOLDED_COUNTRIES]
    rest = next((r for r in rows if norm(r.get(0)) == "Rest of the World"), None)
    if not apart:
        return rows
    if rest is None:
        raise Refusal(f"{name}: no 'Rest of the World' row")
    summed = {0: rest[0], **{c: str(sum(strict_count(norm(r.get(c)), name) for r in (rest, *apart)))
                             for c in rest if c}}
    return [summed if r is rest else r for r in rows if r not in apart]

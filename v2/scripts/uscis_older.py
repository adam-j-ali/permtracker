"""The older layouts of USCIS's quarterly files (FY2013 to FY2023), read only from a local folder
(ingest_uscis_quarterly.py --local). Each file is checked against its own totals, and what doesn't add
up is refused and named.

The office files (I-485, N-400, I-130) come as csv, and some quarters only as pdf. A csv prints each
office's three-letter code; a pdf prints only its name, so its code is the one USCIS's own csv files
give that name in that state, and an office they never name keeps a code of its own ("~" and its name).
"""
from __future__ import annotations

import pathlib
import re
import shutil
import subprocess
from functools import lru_cache

from lib_gov_data import quarter_end
from lib_uscis_sheets import (
    I130_COLUMNS, I130_GROUP_HEADINGS, I130_MEASURE_HEADINGS, I485_GROUP_HEADINGS, MONTHS, N400_COLUMNS,
    N400_GROUP_HEADINGS, OFFICE_COLUMNS, OFFICE_MEASURE_HEADINGS, Listed, Parsed, Refusal, csv_rows, heading,
    norm, quarter_bounds, reconcile_offices, reconcile_parts, strict_count, withheld,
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
PDF_DASHES = str.maketrans(dict.fromkeys("\u2010\u2011\u2012\u2013\u2212", "-"))
# A line that ends the table: the key, the source or a footnote.
ENDS_RE = re.compile(r"^(?:Table Key|Source|References?|Notes?\b|NOTE|D\s|'?-\s+Represents|\d+[ .])")
CODE_RE = re.compile(r"^[A-Z]{3}$")
SOURCE_RE = re.compile(r"\b(" + "|".join(MONTHS) + r") (\d{4})\s*$")


def identify(name: str) -> tuple[str, int, int] | None:
    """(kind, fiscal year, quarter) for an older file's name, or None."""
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
        if not got:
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
    reconcile_offices(p, columns, slack=1, unbounded=unbounded)
    if parts:
        reconcile_parts(p, parts, f"{parts[0]} and {parts[1]}")
    if unbounded:
        p.notes.append(f"blank cells USCIS left in {sorted(unbounded)}, kept empty")
    return p

#!/usr/bin/env python3
"""Write scripts/data/naics_titles.json from the Census Bureau's own code lists.

DOL's PERM disclosure file carries the employer's industry as a bare NAICS code
(`EMP_NAICS`, Form 9089 Section A, Item 13) and no title. The title comes from
the primary source, the Census Bureau's "2-6 digit" code list for each edition,
named on its downloads page (https://www.census.gov/naics/?48967, whose file
list is resources/js/data/naics-downloadables.json):

    https://www.census.gov/naics/2022NAICS/2-6%20digit_2022_Codes.xlsx
    https://www.census.gov/naics/2017NAICS/2-6%20digit_2017_Codes.xlsx
    https://www.census.gov/naics/2012NAICS/2-digit_2012_Codes.xls      (2 to 6 digits, despite the name)
    https://www.census.gov/naics/reference_files_tools/2007/naics07.txt
    https://www.census.gov/naics/reference_files_tools/2002/naics_2_6_02.txt

The newest edition wins where several define a code. A code a later edition
retired keeps its newest title, marked with that edition's year, because
employers still type the code they have always used: until Nov 30 2026 the
table held 2022 and 2017 only, and 73 industry pages (74,063 decisions, 722110
and 454111 the biggest) showed a parent group's name. Sector ranges ("31-33")
are expanded to each two-digit code.

Usage:
    python3 scripts/build_naics_titles.py 2022=<xlsx> 2017=<xlsx> 2012=<xls> 2007=<txt> 2002=<txt>
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

OUT = pathlib.Path(__file__).resolve().parent / "data" / "naics_titles.json"
EDITIONS = (2022, 2017, 2012, 2007, 2002)
MIN_CODES = 2000
CODE = re.compile(r"\d{2}-\d{2}|\d{2,6}")


def clean_title(raw: object) -> str:
    """One space between words, and no quotes around a title the text lists wrap in them."""
    return " ".join(str(raw).split()).strip('"').strip()


def code_cell(raw: object) -> str | None:
    """A code as Census wrote it: a spreadsheet hands back 11.0 for 11."""
    if raw is None:
        return None
    if isinstance(raw, float) and raw.is_integer():
        raw = int(raw)
    s = str(raw).strip()
    return s if CODE.fullmatch(s) else None


def add(out: dict[str, str], code: str, title: str) -> None:
    """One code, or each two-digit code of a sector range."""
    if not title:
        return
    m = re.fullmatch(r"(\d{2})-(\d{2})", code)
    if m:
        for c in range(int(m.group(1)), int(m.group(2)) + 1):
            out[str(c)] = title
    else:
        out[code] = title


def parse_text(text: str) -> dict[str, str]:
    """Code -> title from a text list: 2007's (a sequence number, the code, the title) or 2002's (the code, the title)."""
    lines = re.split(r"\r\r\n|\r\n|\r|\n", text)
    numbered = any(line.lstrip().startswith("Seq.") for line in lines[:3])
    pattern = re.compile(r"^\s*\d+\s+(\S+)\s+(.+?)\s*$" if numbered else r"^\s*(\S+)\s+(.+?)\s*$")
    out: dict[str, str] = {}
    for line in lines:
        m = pattern.match(line)
        if m and CODE.fullmatch(m.group(1)):
            add(out, m.group(1), clean_title(m.group(2)))
    return out


def read_rows(rows) -> dict[str, str]:
    """Code -> title from a spreadsheet's rows (sequence, code, title)."""
    out: dict[str, str] = {}
    for row in rows:
        if not row or len(row) < 3:
            continue
        code = code_cell(row[1])
        if code and row[2] is not None:
            add(out, code, clean_title(row[2]))
    return out


def read_codes(path: str) -> dict[str, str]:
    """Code -> title from one Census list, by its kind of file."""
    if path.endswith(".xlsx"):
        import openpyxl

        wb = openpyxl.load_workbook(path, read_only=True)
        return read_rows(wb.active.iter_rows(values_only=True))
    if path.endswith(".xls"):
        import xlrd

        sheet = xlrd.open_workbook(path).sheet_by_index(0)
        return read_rows(sheet.row_values(i) for i in range(sheet.nrows))
    return parse_text(pathlib.Path(path).read_bytes().decode("latin-1"))


def merge(editions: list[tuple[int, dict[str, str]]]) -> dict[str, list]:
    """Code -> [title, year], the newest edition first."""
    table: dict[str, list] = {}
    for year, codes in sorted(editions, key=lambda e: -e[0]):
        for code, title in codes.items():
            table.setdefault(code, [title, year])
    return table


def main(argv: list[str]) -> int:
    given = dict(a.split("=", 1) for a in argv if "=" in a)
    if sorted(given) != sorted(str(y) for y in EDITIONS):
        print(__doc__)
        return 2
    editions = [(int(y), read_codes(p)) for y, p in given.items()]
    for year, codes in editions:
        if len(codes) < MIN_CODES:
            sys.exit(f"FATAL: only {len(codes)} codes read from the {year} list; not a Census code list")
    table = merge(editions)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(dict(sorted(table.items())), separators=(",", ":")) + "\n")
    by_year = {y: sum(1 for v in table.values() if v[1] == y) for y in EDITIONS}
    print(f"wrote {OUT.name}: {len(table):,} codes; newest title from " + ", ".join(f"{y} {n:,}" for y, n in by_year.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

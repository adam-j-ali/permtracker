#!/usr/bin/env python3
"""build_immigration_suits reads the right line of Table C-2, and refuses a table that isn't the one it knows.

    python3 scripts/test_build_immigration_suits.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_immigration_suits as b  # noqa: E402

TITLE = ("Table C-2. \nU.S. District Courts, During the 12-Month Periods Ending September 30, 2025 and 2026",)
ROWS = [
    TITLE, ("Nature of Suit", "2025", "2026"),
    ("Mandamus and Other", 2132, 2058, 0, 912, 1146, 0, 0),
    ("Immigration, Total¹", 10157, 10818, 230, 10588, 0, 0, 0),
    ("Other Immigration Actions", 9784, 10231, 230, 10001, 0, 0, 0),
]
LIST = "".join(
    f'<a href="/data-news/data-tables/{y}/{m}/{r}/c-2">t</a><a href="/sites/default/files/x/{f}">d</a>'
    for y, m, r, f in (("2026", "09/30", "judicial-business", "jb_c2_0930.2026.pdf"), ("2026", "06/30", "statistical-tables-federal-judiciary", "stfj_c2_630.2026.xlsx"),
                       ("2025", "09/30", "judicial-business", "jb_c2_0930.2025.xlsx")))


def refuses(rows: list[tuple]) -> bool:
    try:
        b.read_table(rows)
    except ValueError:
        return True
    return False


def main() -> None:
    assert b.read_table(ROWS) == {2025: 9784, 2026: 10231}, "the immigration line, never the prisoners' mandamus line"
    assert refuses([("Table C-2, Periods Ending June 30, 2025 and 2026",), *ROWS[1:]]), "another quarter's table"
    assert refuses(ROWS[:-1]), "a table with no such line"
    assert refuses([*ROWS[:-1], ("Other Immigration Actions", 9784, 10231, 230, 9000)]), "parts that don't add up"
    assert [y for y, _p, _w in b.yearly_tables(LIST)] == [2025], "a year with no workbook takes no other table's"
    kept = b.merge([("old", {2024: 1, 2025: 2}), ("new", {2025: 3, 2026: 4})])
    assert [(r["year"], r["suits"], r["page"]) for r in kept] == [(2024, 1, "old"), (2025, 3, "new"), (2026, 4, "new")]
    doc = json.loads(b.OUT.read_text(encoding="utf-8"))
    years = [r["year"] for r in doc["years"]]
    assert years == list(range(years[0], doc["newest"] + 1)), "every year, none missing"
    print("ok: immigration suits")


if __name__ == "__main__":
    main()

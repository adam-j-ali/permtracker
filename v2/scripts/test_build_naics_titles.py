#!/usr/bin/env python3
"""build_naics_titles reads every Census edition's code list, the newest title winning, and the committed table holds
the older codes employers still type (Nov 30 2026: 73 industry pages, 74,063 decisions, showed a parent group's name
because 722110, 454111, 541710 and the like predate the 2017 list).

    python3 scripts/test_build_naics_titles.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_naics_titles as b  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, msg: str) -> None:
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        FAILS.append(msg)


# Census's 2007 text list: a sequence number, the code, the title (some titles quoted), CR line ends.
T2007 = ('Seq. No.        2007 NAICS US Code      2007 NAICS US Title\r\n                \r\n'
         '1       11      "Agriculture, Forestry, Fishing and Hunting"\r\n10      11114   Wheat Farming\r\n'
         '400     31-33   Manufacturing\r\n1500    722110  Full-Service Restaurants\r\n')
# The 2002 list: a three-line header, then the code and the title.
T2002 = ('2002 \r\r\nNAICS \r\r\nCode    2002 NAICS Title\r\r\n        \r\r\n'
         '11      Agriculture, Forestry, Fishing and Hunting\r\r\n44-45   Retail Trade\r\r\n541710  Research and Development in the Physical, Engineering, and Life Sciences\r\r\n')


def main() -> int:
    a = b.parse_text(T2007)
    check(a.get("11") == "Agriculture, Forestry, Fishing and Hunting", f"a quoted 2007 title loses its quotes: {a.get('11')!r}")
    check(a.get("11114") == "Wheat Farming" and "10" not in a, "a sequence number is never read as a code")
    check(all(a.get(c) == "Manufacturing" for c in ("31", "32", "33")), "a sector range becomes each code")
    check(a.get("722110") == "Full-Service Restaurants", "a six-digit 2007 code")
    c = b.parse_text(T2002)
    check(c.get("11") == "Agriculture, Forestry, Fishing and Hunting" and "2002" not in c, f"the 2002 header is skipped: {sorted(c)[:4]}")
    check(c.get("44") == "Retail Trade" and c.get("45") == "Retail Trade", "a 2002 range")
    check(c.get("541710", "").startswith("Research and Development"), "a six-digit 2002 code")

    check(b.code_cell(11.0) == "11" and b.code_cell("31-33") == "31-33" and b.code_cell("") is None, "a spreadsheet's float code reads as digits")

    merged = b.merge([(2022, {"722511": "Full-Service Restaurants", "11": "Agriculture"}),
                      (2012, {"722110": "Old Restaurants", "11": "Old Agriculture"}),
                      (2007, {"722110": "Older Restaurants"})])
    check(merged["11"] == ["Agriculture", 2022], "the newest edition's title wins")
    check(merged["722110"] == ["Old Restaurants", 2012], "a retired code keeps its newest title and that edition's year")

    table = json.loads(b.OUT.read_text())
    years = {v[1] for v in table.values()}
    check(years == {2022, 2017, 2012, 2007, 2002}, f"the committed table holds every edition: {sorted(years)}")
    for code, title, year in [("722110", "Full-Service Restaurants", 2007), ("454111", "Electronic Shopping", 2012),
                              ("541710", "Research and Development in the Physical, Engineering, and Life Sciences", 2002),
                              ("541711", "Research and Development in Biotechnology", 2012), ("541511", "Custom Computer Programming Services", 2022)]:
        check(table.get(code) == [title, year], f"{code} reads {title!r} ({year}): {table.get(code)}")
    check(sum(1 for v in table.values() if v[1] == 2022) >= 2100, "every 2022 code keeps its 2022 title")
    check(not any(v[0].startswith('"') or v[0].endswith('"') or "  " in v[0] for v in table.values()), "no title carries quotes or doubled spaces")
    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

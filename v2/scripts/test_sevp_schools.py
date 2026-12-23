#!/usr/bin/env python3
"""Contract tests for ingest_sevp_schools.py, offline.

The cells are placed where the Dec 16 2026 list puts them.

Run: python3 scripts/test_sevp_schools.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_sevp_schools as schools  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: object = "") -> None:
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else f': {detail}'}")
    if not ok:
        failures.append(name)


def refused(fn) -> bool:
    try:
        fn()
    except schools.Refusal:
        return True
    return False


def chars(text: str, x0: float, top: float = 100.0, width: float = 3.0) -> list[dict]:
    return [{"text": t, "x0": x0 + i * width, "x1": x0 + (i + 1) * width, "top": top} for i, t in enumerate(text)]


def row(top: float, code: str, school: str = "A College", campus: str = "Main", f1: str = "Y", m1: str = "N",
        city: str = "Allen", state: str = "TX") -> list[tuple[float, float, str]]:
    return [(top, 20.2, school), (top, 245.9, campus), (top, 390.72, f1), (top, 405.12, m1), (top, 416.4, city),
            (top, 492.0, state), (top, 515.3, code)]


CODE = "DAL214F00949000"

# A clipped campus name ends exactly where the F flag starts.
merged = chars("Health", 372.72) + chars("Y", 390.72)
check("a flag that touches a name is its own cell", [t for _, _, t in schools.runs(merged)] == ["Health", "Y"], schools.runs(merged))
city = chars("Park", 404.4) + chars("Elmira", schools.CITY_START)
check("a city starts its own cell", [t for _, _, t in schools.runs(city)] == ["Park", "Elmira"], schools.runs(city))

got = schools.campus_rows([(97.4, 20.2, "SCHOOL NAME")] + row(109.4, CODE))
check("a row reads into its columns, the heading left out",
      got == [{"code": CODE, "school": "A College", "campus": "Main", "f1": 1, "m1": 0, "city": "Allen", "state": "TX"}], got)

wrapped = row(200.0, CODE, campus="") + [(195.0, 245.9, "Manhattan "), (205.0, 245.9, "Campus")]
got = schools.campus_rows(wrapped)
check("a name on two lines joins its own row", [r["campus"] for r in got] == ["Manhattan Campus"], got)

got = schools.campus_rows(row(109.4, CODE, city="Cranberry TownshipPA", state=""))
check("a long city that runs into the state is parted", (got[0]["city"], got[0]["state"]) == ("Cranberry Township", "PA"), got)

check("a row with no F answer refuses", refused(lambda: schools.campus_rows(row(109.4, CODE, f1=""))))
check("the list's date is read from its heading", schools.listed_on("Updated\nDecember 16, 2026") == "2026-12-16")
check("a first page with no date refuses", refused(lambda: schools.listed_on("SEVP Certified Schools")))

full = [{"code": f"c{i}"} for i in range(schools.MIN_CAMPUSES)]
check("a whole list passes", not refused(lambda: schools.check(full)))
check("a half-read list refuses", refused(lambda: schools.check(full[:100])))
check("a repeated campus code refuses", refused(lambda: schools.check(full + full[:1])))

if failures:
    print(f"\n{len(failures)} failed")
    sys.exit(1)
print("\nall passed")

#!/usr/bin/env python3
"""The yearbook readers, on the FY2024 tables as the workbook holds them."""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_ohss_yearbook import OhssError, classes, countries, series, states  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "ohss")
FAILED = 0


def check(name: str, got, want) -> None:
    global FAILED
    if got != want:
        FAILED += 1
        print(f"FAIL {name}: {got!r} != {want!r}")


if __name__ == "__main__":
    with open(os.path.join(FIXTURES, "fy2024.json"), encoding="utf-8") as f:
        sheet = {k: [tuple(r) for r in v] for k, v in json.load(f).items()}
    by_country = countries(sheet["countries"])
    check("years", (by_country["years"][0], by_country["years"][-1]), (2015, 2024))
    india = next(c for c in by_country["countries"] if c["name"] == "India")
    check("India FY2024", india["values"][-1], 66800)
    check("FY2024 total", by_country["total"][-1], 1364090)
    mix = classes(sheet["classes"])["classes"]
    check("employment FY2024", mix[2]["values"][-1], 171120)
    check("the classes add to the total", sum(c["values"][-1] for c in mix), 1364090)
    history = series(sheet["history"], 1, 2)
    check("history ends", (history[1820], history[2024]), (8390, 1364090))
    try:
        countries(sheet["countries"][:40])
        check("a cut table is refused", False, True)
    except OhssError:
        pass
    with open(os.path.join(FIXTURES, "states.csv"), encoding="utf-8") as f:
        rows = states(f.read())
    check("California FY2024 is a figure", next(r for r in rows if r["state"] == "California")["greenCards"] > 100000, True)
    print(f"{FAILED} failures")
    sys.exit(1 if FAILED else 0)

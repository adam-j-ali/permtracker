#!/usr/bin/env python3
"""audit_staleness.py's typed figures: each one's value in its file, its last day, and the words it's dated by.

Run:  python3 scripts/test_typed_figures.py
"""
from __future__ import annotations

import json
import pathlib

from audit_staleness import DATED, said_with, typed_problems

ROW = {"name": "A fee", "file": "x.ts", "key": "fee", "value": 105, "last_day": "2027-09-30", "source": "the notice"}


def said(today: str, text: str = "fee: 105,") -> list[str]:
    return typed_problems([ROW], today, lambda _: text)


def dated(body: str, figure: str) -> bool:
    at = body.index(figure)
    return DATED.search(said_with(body, at, at + len(figure))) is not None


def main() -> None:
    assert said("2027-09-30") == [], "good through its last day"
    assert "read the notice again" in said("2027-10-01")[0]
    assert "types 110" in said("2027-01-01", "fee: 110,")[0]
    assert "types nothing" in said("2027-01-01", "// fee: 105\nother: 105")[0]
    path = pathlib.Path(__file__).resolve().parent / "data" / "typed_figures.json"
    rows = json.loads(path.read_text(encoding="utf-8"))["figures"]
    assert len(rows) >= 4
    assert typed_problems(rows, "2026-12-22") == [], "the list matches the files"
    chart = '\n<BarsFigure\n  bars={[\n    { sub: "13,090 of 412,112" }\n  ]}\n  counted="Decided October 2023 through September 2026."\n/>\n'
    assert dated(chart, "412,112"), "a figure an article draws is dated by its own caption"
    assert not dated(chart + "\nDOL decided 88,001 cases.\n", "88,001"), "a sentence after it isn't"
    assert not dated(chart.replace(" 2023", "").replace(" 2026", ""), "412,112"), "nor is a figure with no date in it"
    assert dated("It rose. DOL held 88,001 cases in June 2026. More.", "88,001")
    assert not dated("Since June 2026. DOL held 88,001 cases. More.", "88,001"), "a sentence is dated by its own words"
    print("ok: typed figures")


if __name__ == "__main__":
    main()

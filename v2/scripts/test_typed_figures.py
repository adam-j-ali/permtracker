#!/usr/bin/env python3
"""audit_staleness.py's typed figures: each one's value in its file, and its last day.

Run:  python3 scripts/test_typed_figures.py
"""
from __future__ import annotations

import json
import pathlib

from audit_staleness import typed_problems

ROW = {"name": "A fee", "file": "x.ts", "key": "fee", "value": 105, "last_day": "2027-09-30", "source": "the notice"}


def said(today: str, text: str = "fee: 105,") -> list[str]:
    return typed_problems([ROW], today, lambda _: text)


def main() -> None:
    assert said("2027-09-30") == [], "good through its last day"
    assert "read the notice again" in said("2027-10-01")[0]
    assert "types 110" in said("2027-01-01", "fee: 110,")[0]
    assert "types nothing" in said("2027-01-01", "// fee: 105\nother: 105")[0]
    path = pathlib.Path(__file__).resolve().parent / "data" / "typed_figures.json"
    rows = json.loads(path.read_text(encoding="utf-8"))["figures"]
    assert len(rows) >= 4
    assert typed_problems(rows, "2026-12-22") == [], "the list matches the files"
    print("ok: typed figures")


if __name__ == "__main__":
    main()

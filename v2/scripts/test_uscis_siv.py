#!/usr/bin/env python3
"""USCIS's Afghan and Iraqi special immigrant report, on real slices of two years."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_siv import SivError, parse  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "uscis", "siv")
FAILED = 0


def check(name: str, got, want) -> None:
    global FAILED
    if got != want:
        FAILED += 1
        print(f"FAIL {name}: {got!r} != {want!r}")


def text(name: str) -> str:
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as f:
        return f.read()


if __name__ == "__main__":
    got = parse(text("fy2025.txt"))
    check("FY2025 Afghans", got["afghan"], {"filed": 102, "approved": 103, "denied": 13, "closed": 3, "revoked": 7})
    check("FY2025 has no visas row", "visas" in got["total"], False)
    got = parse(text("fy2023.txt"))
    check("FY2023 Iraqi approvals", got["iraqi"]["approved"], 22)
    check("FY2023 visas, principals and family", (got["afghan"]["visas"], got["afghan"]["familyVisas"]), (6660, 20108))
    try:
        parse("18 N/A 102 N/A 120")
        check("a table with rows missing is refused", False, True)
    except SivError:
        pass
    print(f"{FAILED} failures")
    sys.exit(1 if FAILED else 0)

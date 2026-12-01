#!/usr/bin/env python3
"""comparable_wage gives the yearly figure comparableWage gives, case for case.

Both read scripts/data/wage_cases.json; the site's half is src/lib/__tests__/wageFormat.test.ts. A wage the index
sorts by that differs from the one a page shows would put a case in the wrong place on the page that sorts by it.

    python3 scripts/test_lib_wage.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from lib_wage import comparable_wage  # noqa: E402

CASES = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "wage_cases.json").read_text())["cases"]


def main() -> int:
    failures = 0
    for c in CASES:
        got = comparable_wage(c["wage"], c["unit"])
        want = c["yearly"]
        ok = (got is None and want is None) or (got is not None and want is not None and abs(got - want) < 1e-6)
        print(f"  {'ok  ' if ok else 'FAIL'} {c['wage']!r} {c['unit']!r} -> {got!r} (want {want!r})")
        failures += 0 if ok else 1
    if len(CASES) < 15:
        print("  FAIL the shared cases file holds too few cases to judge")
        failures += 1
    print()
    print(f"{failures} failure(s)" if failures else "all checks passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

"""build_lca_employer_jobs.py: an employer's spellings count on one page, the floor, the recent years and the quartiles.

    python3 scripts/test_lca_employer_jobs.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_lca_employer_jobs as b  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    if got != want:
        FAILED.append(f"{name}: got {got!r}, wanted {want!r}")


PAGES = {"acme": "acme", "acme-inc": "acme"}
NAMES = {"acme": "Acme"}
# (spelling, job, fiscal year, yearly wage, title, LCAs)
ROWS = [
    ["acme", "15-1252", 2026, 100000.0, "Software Developers", 2],
    ["acme-inc", "15-1252", 2026, 120000.0, "Software Developers", 2],
    ["acme", "15-1252", 2025, 140000.0, "Software Developers", 2],
    ["acme", "15-1252", 2022, 500000.0, "Computer Programmers", 1],
    ["acme", "13-2011", 2026, 90000.0, "Accountants", 4],
    ["small", "13-2011", 2026, 80000.0, "Accountants", 5],
]


def main() -> int:
    rows = {(r[0], r[1], r[2]): dict(zip(b.COLS, r)) for r in b.plan(ROWS, PAGES, NAMES)}
    recent = rows[("acme", "15-1252", 0)]
    check("both spellings on one page, the old year out of the recent row", recent["n"], 6)
    check("the middle is over the wages, not the rows", (recent["p25"], recent["p50"], recent["p75"]), (105000, 120000, 135000))
    check("the years the recent row covers", (recent["fy_from"], recent["fy_to"]), (2024, 2026))
    check("the title most LCAs carry", recent["title"], "Software Developers")
    check("a year under the floor has no row", ("acme", "15-1252", 2026) in rows, False)
    check("four filings make no row", ("acme", "13-2011", 0) in rows, False)
    check("five do", rows[("small", "13-2011", 0)]["p50"], 80000)
    check("a spelling with no page keeps its own slug", rows[("small", "13-2011", 2026)]["name"], "small")
    check("the wage rule is the site's", "BETWEEN 10000 AND 1500000" in b.READ_SQL and "CASE WHEN wage_unit" in b.READ_SQL, True)
    ts = (pathlib.Path(__file__).resolve().parents[1] / "src" / "lib" / "wageStats.ts").read_text()
    check("the floor the page and the API name", f"MIN_FOR_EMPLOYER_JOB = {b.MIN_WAGES};" in ts, True)
    print("\n".join(FAILED) or "ok")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())

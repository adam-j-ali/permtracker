"""The refugee admissions loader (ingest_refugee_admissions.py) on a small made-up report.

Run: python3 scripts/test_refugee_admissions.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_refugee_admissions as r  # noqa: E402
from lib_test_xlsx import xlsx_bytes  # noqa: E402

URL = "https://www.rpc.state.gov/documents/x.xlsx"


def tab(fy: int, countries: list[tuple[str, list[int]]], ceiling: int, grand: list[int] | None = None) -> list[list]:
    months = grand if grand is not None else [sum(c[1][i] for c in countries) for i in range(12)]
    head = ["Country of Chargeability", None, "Ceiling", "to the U.S.", *r.MONTHS]
    rows = [[None], [None], ["as of 30-November-2026"], head, [f"Fiscal Year {fy}"], ["Africa"]]
    rows += [[None, name, None, sum(m), *m] for name, m in countries]
    rows.append([None, "Total Africa", None, sum(months), *months])
    rows.append([None, "Grand Totals", ceiling, sum(months), *months])
    return rows


def two_months(a: int, b: int) -> list[int]:
    return [a, b] + [0] * 10


def expect_refusal(call, words: str) -> None:
    try:
        call()
    except r.Refusal as exc:
        assert words in str(exc), str(exc)
        return
    raise AssertionError(f"not refused: {words}")


def test_reads_years_and_nationalities() -> None:
    blob = xlsx_bytes({
        "Cumulative Summary": [["x"]],
        "2026": tab(2026, [("Alpha", two_months(1, 2)), ("Beta", two_months(5, 0))], 100),
        "2027": tab(2027, [("Alpha", two_months(3, 4))], 17500),
    })
    doc = r.read_workbook(blob, URL)
    assert doc["asOf"] == "2026-11-30"
    assert [y["fy"] for y in doc["years"]] == [2027, 2026]
    assert doc["years"][0] == {"fy": 2027, "ceiling": 17500, "total": 7, "months": two_months(3, 4)}
    assert doc["nationalities"][1]["rows"] == [("Beta", 5), ("Alpha", 3)]


def test_refuses_a_tab_that_doesnt_add_up() -> None:
    blob = xlsx_bytes({"2027": tab(2027, [("Alpha", two_months(3, 4))], 100, grand=two_months(3, 5))})
    expect_refusal(lambda: r.read_workbook(blob, URL), "add to")


def test_refuses_other_month_columns() -> None:
    rows = tab(2027, [("Alpha", two_months(1, 1))], 100)
    rows[3] = ["Country of Chargeability", None, "Ceiling", "to the U.S.", "NOV", "OCT", *r.MONTHS[2:]]
    expect_refusal(lambda: r.read_workbook(xlsx_bytes({"2027": rows}), URL), "month columns")


def test_address_is_read_off_the_page() -> None:
    page = '<a href="/documents/Refugee Admissions Report as of November 30, 2026.xlsx">Report</a>'
    assert r.report_url(page) == (
        "https://www.rpc.state.gov/documents/Refugee%20Admissions%20Report%20as%20of%20November%2030%2C%202026.xlsx"
    )
    expect_refusal(lambda: r.report_url("<p>nothing</p>"), "no Refugee Admissions Report link")


def main() -> int:
    for test in (test_reads_years_and_nationalities, test_refuses_a_tab_that_doesnt_add_up,
                 test_refuses_other_month_columns, test_address_is_read_off_the_page):
        test()
        print(f"ok {test.__name__}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

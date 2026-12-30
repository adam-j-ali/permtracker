#!/usr/bin/env python3
"""A PERM application DOL typed in by hand counts from the day it was filed, not the day it was typed in.

Run: python3 scripts/test_hand_typed_filing_day.py
"""
import pathlib
import sqlite3
import sys
import tempfile
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_perm_disclosure as perm  # noqa: E402

HEAD = ["CASE_NUMBER", "CASE_STATUS", "RECEIVED_DATE", "DECISION_DATE", "WORKSITE_STATE"]
ROWS = [["G-100-26141-000001", "Certified", "2026-05-21", "2026-08-26", "CALIFORNIA"],
        ["G-100-25310-000002", "Certified", "2025-11-06", "2026-08-26", "CALIFORNIA"]]


def workbook(path: pathlib.Path) -> None:
    ns = perm.SPREADSHEET_NS.strip("{}")
    rows = "".join(
        f'<row r="{i}">' + "".join(f'<c r="{chr(65 + j)}{i}" t="str"><v>{v}</v></c>' for j, v in enumerate(r)) + "</row>"
        for i, r in enumerate([HEAD, *ROWS], 1))
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/sharedStrings.xml", f'<sst xmlns="{ns}"/>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{ns}"><sheetData>{rows}</sheetData></worksheet>')


# DOL's stamp for a case it typed in is midnight Eastern, written three ways; an online filing has a real time of day.
STAMPS = {"typed": "2025-10-09T04:00:00", "typed-z": "2025-10-28T04:00:00Z", "typed-ms": "2025-11-20T05:00:00.00Z",
          "online": "2025-10-28T14:04:00Z"}


def main() -> int:
    con = sqlite3.connect(":memory:")
    con.execute("CREATE TABLE s (n TEXT, submitted_date TEXT)")
    con.executemany("INSERT INTO s VALUES (?, ?)", STAMPS.items())
    typed = {n for (n,) in con.execute(f"SELECT n FROM s WHERE {perm.TYPED_BY_HAND}")}
    if typed != {"typed", "typed-z", "typed-ms"}:
        print(f"FAIL: read as typed in by hand: {sorted(typed)}")
        return 1
    acc = perm.empty_totals()
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "PERM_Disclosure_Data_FY2026_Q4.xlsx"
        workbook(path)
        perm.parse_file(str(path), set(), acc, filed={"G-100-26141-000001": "2025-10-09"})
    want = {"2025-10": [321], "2025-11": [293]}
    got = dict(acc["cohorts"])
    if got != want or dict(acc["frontier"]["2026-08"]) != {"2025-10": 1, "2025-11": 1}:
        print(f"FAIL: days by filing month {got}, wanted {want}; frontier {dict(acc['frontier'])}")
        return 1
    print("ok: a case DOL typed in by hand counts from its filing day, and an online one from the file's")
    return 0


if __name__ == "__main__":
    sys.exit(main())

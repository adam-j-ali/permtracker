#!/usr/bin/env python3
"""Probes for uscis_i407.py: a cut file and the total it must add to.

    python3 scripts/test_uscis_i407.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uscis_i407 as m  # noqa: E402
from lib_uscis_sheets import Listed, Refusal  # noqa: E402

CUT = b"""USCIS Field Office or Service Center Location,,,Forms  Processed
Total,,,"1,142"
,,,
International Field Office by Country,,,
China,,,
,Beijing,BEI,108
,Guangzhou,GZH,"1,034"
Cuba,,,
,Havana,HAV,
"""


PDF = """USCIS Field Office
International Office by Country                    Forms Processed
Total                                                        120
 China
          Beijing                             BEI            120
        Havana                                HAV              -
- Represents zero.
"""


def main() -> int:
    name = "IO_I-407_Performance_Data_fy2018_qtr2.csv"
    ok = m.identify(name) == (m.KIND, 2018, 2)
    listed = Listed(m.KIND, 2018, 2, name, name)
    p = m.parse(listed, CUT)
    ok &= [r["processed"] for r in p.rows] == [108, 1034, None]
    ok &= p.rows[2]["place"] == "Cuba" and p.rows[0]["quarter_end"] == "2018-03-31"
    total, offices = m.pdf_table("x.pdf", PDF)
    ok &= total == 120 and offices == [("China", "Beijing", "BEI", 120), ("China", "Havana", "HAV", 0)]
    try:
        m.parse(listed, CUT.replace(b'"1,142"', b'"1,143"'))
        ok = False
    except Refusal as exc:
        ok &= "add to" in str(exc)
    print("all probes passed" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

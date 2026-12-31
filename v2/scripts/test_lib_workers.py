#!/usr/bin/env python3
"""The names a sponsored worker's facts are shown by: one spelling a country, a status in words, a typed school in
ordinary capitals."""
from __future__ import annotations

import sys

from ingest_perm_disclosure import worker_fields
from lib_workers import _COUNTRIES, country_label, display, one_country, one_spelling, one_visa

failures = 0


def check(name: str, got, want) -> None:
    global failures
    if got != want:
        failures += 1
        print(f"  FAIL {name}\n         got  {got}\n         want {want}")


def main() -> int:
    same = _COUNTRIES["same"]
    check("no spelling leads to one that leads on", [v for v in same.values() if v in same], [])
    check("a file's spelling is stored as ours, for citizenship and birth alike",
          [worker_fields({"citizenship": "Swaziland", "birth_country": "ST LUCIA"})[k] for k in ("citizenship", "birthCountry")],
          ["ESWATINI", "SAINT LUCIA"])
    check("a country with one spelling is left as printed", [one_country(c) for c in ("INDIA", "PALESTINE")], ["INDIA", "PALESTINE"])
    check("a country typed both ways is one", [one_country(c) for c in ("IVORY COAST", "COTE D'IVOIRE")], ["COTE D'IVOIRE"] * 2)
    check("a visa the forms name two ways is one, the rest as printed", [one_visa(v) for v in ("E-3 Australian", "E-3", "H-1B1 Chile", None)],
          ["E-3", "E-3", "H-1B1 Chile", None])
    check("a country reads in ordinary capitals",
          [country_label(c) for c in ("TRINIDAD AND TOBAGO", "COTE D'IVOIRE", "BURMA (MYANMAR)", "GUINEA-BISSAU")],
          ["Trinidad and Tobago", "Côte d'Ivoire", "Burma (Myanmar)", "Guinea-Bissau"])
    check("a typed school is one whatever its capitals and spacing, under its commonest spelling",
          one_spelling({"MIT": 2, "mit": 1, "Ohio  State": 1, "OHIO STATE": 3}), {"MIT": 3, "OHIO STATE": 4})
    check("a status reads in words, and a visa as itself",
          [display("visa_class", v) for v in ("NOT IN USA", "PAROLEE", "H-1B", "")],
          ["Living abroad", "Paroled into the U.S.", "H-1B", "Not stated"])
    check("a school or a field typed in capitals reads in ordinary ones; one typed otherwise is left alone",
          [display("institution", "THE UNIVERSITY OF TEXAS AT DALLAS"), display("institution", "TEXAS A&M UNIVERSITY"),
           display("major", "ELECTRO-MECHANICAL ENGINEERING"), display("major", "iOS Development")],
          ["The University of Texas at Dallas", "Texas A&M University", "Electro-Mechanical Engineering", "iOS Development"])
    print("ALL PASS" if not failures else f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

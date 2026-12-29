#!/usr/bin/env python3
"""Probes for uscis_i140_places.py: a cut file, the period its title says, and the sums it must keep.

    python3 scripts/test_uscis_i140_places.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uscis_i140_places as m  # noqa: E402
from lib_uscis_sheets import Listed, Refusal  # noqa: E402

HEAD = ",".join(f"({c})" for c in m.CATEGORIES)


def row(place: str, figures: list[int]) -> str:
    return ",".join([place, *(str(f) if f else " - " for f in figures), str(sum(figures))])


def sheet(places: list[str], total: list[int]) -> bytes:
    return "\n".join(["Form I-140", "Receipts by Beneficiary Country of Birth and Employment-Based Preference",
                      "Fiscal Year 2023 (Q2)", f"Beneficiary Country of Birth,{HEAD},Total", row("Total", total),
                      *places, "Notes:"]).encode()


def main() -> int:
    one = [1, 0, 0, 0, 0, 0, 0, 0]
    places = [row(f"C{i}", one) for i in range(40)]
    total = [40, 0, 0, 0, 0, 0, 0, 0]
    name = "I140_FY23_Q2_REC_COB.csv"
    ok = m.identify(name) == (m.KIND, 2023, 2)
    listed = Listed(m.KIND, 2023, 2, name, name)
    p = m.parse(listed, sheet(places, total))
    ok &= len(p.rows) == 40 * len(m.CATEGORIES) and p.rows[0]["measure"] == "received"
    ok &= p.rows[0]["first_quarter"] == p.rows[0]["last_quarter"] == 2 and p.rows[1]["count"] == 0
    for bad, needle in ((sheet(places, [50, 0, 0, 0, 0, 0, 0, 0]), "against a total"),
                        (sheet(places, total).replace(b"(Q2)", b"(Q3)"), "the sheet says")):
        try:
            m.parse(listed, bad)
            ok = False
        except Refusal as exc:
            ok &= needle in str(exc)
    print("all probes passed" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

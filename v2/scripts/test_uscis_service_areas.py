#!/usr/bin/env python3
"""Probes for build_uscis_service_areas.py's ZIP packing: every live ZIP code answers with USCIS's own office, and a
retired or unknown one answers "not on the list".

    python3 scripts/test_uscis_service_areas.py
"""
from __future__ import annotations

import json
import os
import pathlib
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_uscis_service_areas as m  # noqa: E402

HEAD = "ZipCode,IsRetired,FieldOfficeDesignation,ASYDesignation\n"


def look_up(packed: dict, zip_code: str) -> tuple[str, str] | None:
    """What the browser does: the group for the first three digits, then the last two in its row."""
    pairs, row = packed.get(zip_code[:3], [[], ""])
    mark = row[int(zip_code[3:])] if row else m.NOT_LISTED
    return None if mark == m.NOT_LISTED else tuple(pairs[m.PAIR_DIGITS.index(mark)])


def main() -> int:
    rows = [("00501", "FALSE", "NYC", "ZNY"), ("00599", "FALSE", "HAR", "ZNK"), ("00502", "TRUE", "HAR", "ZNK"),
            ("99950", "FALSE", "ANC", "ZSF")]
    m.MIN_ROWS = 1
    live = m.live_rows(HEAD + "".join(f"{z},{gone},{o},{a}\n" for z, gone, o, a in rows))
    packed = m.pack_zips(live)
    ok = all(look_up(packed, z) == (o, m.ASYLUM[a]) for z, gone, o, a in rows if gone == "FALSE")
    ok &= look_up(packed, "00502") is None and look_up(packed, "00000") is None and look_up(packed, "12345") is None
    try:
        m.pack_zips(live + live)
        ok = False
    except RuntimeError:
        pass
    # The committed file: rows of 100, and every mark points at a pair it holds.
    held = json.loads(m.ZIPS_OUT.read_text())["prefixes"]
    ok &= len(held) > 900 and all(
        len(row) == m.ROW and all(c == m.NOT_LISTED or m.PAIR_DIGITS.index(c) < len(pairs) for c in row)
        for pairs, row in held.values())
    ok &= json.loads(m.OUT.read_text())["asOf"] == json.loads(m.ZIPS_OUT.read_text())["asOf"]
    print("ok" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

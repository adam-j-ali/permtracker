"""Tests for ingest_cbp_encounters.py: which files are read for which years, how rows are summed, what's refused."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_cbp_encounters as cbp  # noqa: E402

FAILS: list[str] = []
HEAD = ",".join(cbp.HEADER)


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def refuses(what: str, fn, words: str) -> None:
    try:
        fn()
    except cbp.Refusal as exc:
        check(words in str(exc), f"{what}: refused ({exc})")
        return
    check(False, f"{what}: not refused")


def main() -> int:
    page = ('<a href="/sites/default/files/2025-11/nationwide-encounters-fy22-fy25-state.csv">a</a>'
            '<a href="/sites/default/files/2025-11/nationwide-encounters-fy22-fy25-aor.csv">b</a>'
            '<a href="https://www.cbp.gov/sites/default/files/2026-11/nationwide-encounters-fy24-fy27-oct-state.csv">c</a>'
            '<a href="https://evil.example/sites/default/files/2026-12/nationwide-encounters-fy25-fy28-state.csv">d</a>')
    files = cbp.state_files(page)
    check([(f["first"], f["last"], f["posted"]) for f in files] == [(2022, 2025, "2025-11"), (2024, 2027, "2026-11")],
          f"reads CBP's own state files only, oldest first: {files}")
    plan = cbp.newest_for_each_year(files)
    check(plan[2023] is files[0] and plan[2024] is files[1] and plan[2027] is files[1],
          "takes each fiscal year from the newest file that covers it")
    check(cbp.month_key(2027, "OCT") == "2026-10" and cbp.month_key(2026, "SEP") == "2026-09", "October opens the year")

    text = "\n".join([HEAD,
                      "2026,FYTD,OCT,Southwest Land Border,TX,Single Adults,MEXICO,Title 8,100",
                      "2026,FYTD,OCT,Southwest Land Border,TX,Single Adults,MEXICO,Title 8,5",
                      "2026,FYTD,OCT,Northern Land Border,WA,FMUA,CANADA,Title 8,7",
                      "2027 (FYTD),FYTD,OCT,Southwest Land Border,AZ,UAC,GUATEMALA,Title 8,3",
                      "2025,FYTD,SEP,Southwest Land Border,TX,Single Adults,MEXICO,Title 8,999"])
    cells = cbp.parse(text, {2026, 2027})
    check(cells[("2025-10", "Southwest Land Border", "TX", "Single Adults", "MEXICO", "Title 8", 2026)] == 105,
          "adds up a row CBP splits in two")
    check(("2026-10", "Southwest Land Border", "AZ", "UAC", "GUATEMALA", "Title 8", 2027) in cells,
          "reads a year marked FYTD")
    check(all(k[6] != 2025 for k in cells), "leaves out a year another file covers")
    s = cbp.summary(cells)
    check([m["month"] for m in s["months"]] == ["2025-10", "2026-10"] and s["months"][0]["total"] == 112,
          f"totals each month: {s['months']}")
    check(s["months"][0]["groups"]["Families (adults and children together)"] == 7, "names CBP's groups in plain words")
    check(s["citizenship"][0] == {"name": "MEXICO", "n": 105}, f"ranks citizenships over the last 12 months: {s['citizenship']}")
    refuses("a file whose columns changed", lambda: cbp.parse("A,B\n1,2", {2026}), "columns changed")
    refuses("too few months", lambda: cbp.check(s), "months read")
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

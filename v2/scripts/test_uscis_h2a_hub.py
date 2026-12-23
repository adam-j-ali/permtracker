#!/usr/bin/env python3
"""Contract tests for ingest_uscis_h2a_hub.py, offline.

The fixture is a cut of the hub's FY2026 export (read 2026-12-22): ten published rows, twelve measures each, with the
tax ID and ZIP code cells overwritten. Run: python3 scripts/test_uscis_h2a_hub.py
"""
from __future__ import annotations

import pathlib
import sys
import tempfile
from collections import Counter

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import ingest_uscis_h2a_hub as h2a  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILS: list[str] = []


def check(label: str, got, want) -> None:
    print(("  ok   " if got == want else "  FAIL ") + label + ("" if got == want else f"  (got {got!r}, want {want!r})"))
    if got != want:
        FAILS.append(label)


def refuses(label: str, fn) -> None:
    try:
        fn()
    except h2a.hub.Refusal:
        check(label, True, True)
        return
    check(label, "no refusal", "a refusal")


def main() -> int:
    text = (HERE / "fixtures" / "h2a_hub_cut.csv").read_text()
    rows = h2a.parse(text, 2026)
    lines = text.splitlines()
    head = lines[0]
    raw_total = sum(int(line.rsplit(",", 1)[1].strip('"').replace(",", ""))
                    for line in lines[1:] if "Approval" in line)
    check("approvals are the export's approval cells added up", h2a.approvals(rows), raw_total)
    check("no tax ID, ZIP or occupation kept", sorted(rows[0]), sorted(["fy", "employer", "employer_slug", "naics_sector", "city", "state", *h2a.COLUMNS]))
    check("one row an employer, sector, city and state", len({tuple(r[k] for k in h2a.KEPT) for r in rows}), len(rows))
    refuses("another year's rows are refused", lambda: h2a.parse(text, 2025))
    refuses("a published row short of a measure is refused", lambda: h2a.parse("\n".join(lines[:-1]), 2026))
    refuses("an unknown measure is refused", lambda: h2a.parse(head + "\n" + lines[1].replace("New Employment Approval", "Something Else"), 2026))

    got = h2a.approvals(rows)
    check("a year 1% under the last load passes", h2a.compare(2026, rows, {"2026": {"approvals": int(got * 1.01)}}), [])
    check("a year 3% under the last load is refused", len(h2a.compare(2026, rows, {"2026": {"approvals": int(got * 1.04)}})), 1)
    check("a year far under the archive's file is refused", len(h2a.compare(2015, rows, {})), 1)

    with tempfile.TemporaryDirectory() as tmp:
        db = SqliteTurso()
        db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
        check("every row is stored", h2a.store(db, 2026, rows), len(rows))
        check("the same year again writes nothing", h2a.store(db, 2026, rows), 0)
        changed = [{**rows[0], "new_appr": rows[0]["new_appr"] + 1}, *rows[1:]]
        check("one changed row writes one row", h2a.store(db, 2026, changed), 1)
        check("a row the hub no longer lists is deleted", (h2a.store(db, 2026, changed[1:]),
              int(db.scalar(f"SELECT count(*) FROM {h2a.TABLE}"))), (1, len(rows) - 1))
        check("and comes back when it's listed again", h2a.store(db, 2026, rows), 1)
        cols = [r[1] for r in h2a.query_rows(db, f"PRAGMA table_info({h2a.TABLE})")]
        check("the table has no tax ID or ZIP column", [c for c in cols if "tax" in c or "zip" in c], [])
        check("the totals by slug add up", sum(sum(v[i] for i, c in enumerate(h2a.COLUMNS) if c.endswith("_appr"))
                                             for v in h2a.held_by_slug(db, 2026).values()), got)
        cache = pathlib.Path(tmp) / "cache"
        cache.mkdir()
        h2a.cache_file(cache, 2026).write_text("[]")
        check("a cached year asks USCIS nothing", h2a.year_rows(cache, 2026, refresh=False, pause=False), ([], False))
        moved: Counter = Counter()
        h2a.load_year(db, 2026, rows, {}, 4, moved=moved)
        check("an unchanged year moves no page", len(moved), 0)

    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""How many saved cases still hold the day our checks first saw a certification instead of DOL's own day. Counts only.

Until Dec 21 2026 a saved PERM case could be filled with the day the sweep first saw CERTIFIED. DOL's decision can be
days earlier, and the I-140's 180 days run from DOL's day, so a seen day kept as the certification day shows a
deadline that's too late. This reads every live saved case with a certification day from Convex, its case's first
CERTIFIED sighting from the sweep's record (`perm_case_events`), and DOL's own day from its quarterly file
(`perm_cases`), and prints how the days agree. No case number, account or day is printed, and nothing is written.

    python3 scripts/count_seen_certification_days.py     # from v2/, DATABASE_URL and DATABASE_AUTH_TOKEN set
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import Database, et_date, query_rows  # noqa: E402

V2 = pathlib.Path(__file__).resolve().parent.parent
PAGE = 1000
CHUNK = 200

# One page of live cases with a certification day: the DOL number and the day, nothing else.
QUERY = """
const page = await ctx.db.query("cases")
  .withIndex("by_deletedAt_caseNumber", (q) => q.eq("deletedAt", undefined).gte("caseNumber", ""))
  .paginate({ numItems: %d, cursor: %s });
return {
  rows: page.page.filter((c) => c.isSample !== true && c.eta9089CertificationDate)
    .map((c) => [c.caseNumber, c.eta9089CertificationDate]),
  cursor: page.continueCursor, done: page.isDone,
};
"""


def saved_days() -> list[tuple[str, str]]:
    """Every live saved case's (DOL number, certification day), read from production."""
    out: list[tuple[str, str]] = []
    cursor = None
    while True:
        got = subprocess.run(
            ["npx", "convex", "run", "--prod", "--inline-query", QUERY % (PAGE, json.dumps(cursor))],
            cwd=V2, capture_output=True, text=True, timeout=120, check=False)
        if got.returncode != 0:
            raise SystemExit(f"FATAL: Convex didn't answer (exit {got.returncode})")
        page = json.loads(got.stdout[got.stdout.index("{"):])
        out += [(str(n).strip().upper(), str(d)[:10]) for n, d in page["rows"]]
        if page["done"]:
            return out
        cursor = page["cursor"]


def tally(saved: list[tuple[str, str]], dol: dict[str, str], seen: dict[str, str]) -> dict[str, int]:
    """Each saved day against DOL's file first, then the day we first saw it. Pure, so it's tested."""
    out = {"withDay": len(saved), "matchesDol": 0, "seenNotDol": 0, "seenDolUnknown": 0, "otherNotDol": 0, "otherDolUnknown": 0}
    for number, day in saved:
        ours = seen.get(number) == day
        if number in dol:
            out["matchesDol" if dol[number] == day else "seenNotDol" if ours else "otherNotDol"] += 1
        else:
            out["seenDolUnknown" if ours else "otherDolUnknown"] += 1
    return out


def main() -> int:
    saved = [(n, d) for n, d in saved_days() if n.startswith("G-")]
    numbers = sorted({n for n, _ in saved})
    db = Database()
    dol: dict[str, str] = {}
    seen: dict[str, str] = {}
    for i in range(0, len(numbers), CHUNK):
        part = numbers[i:i + CHUNK]
        marks = ",".join("?" * len(part))
        for n, d in query_rows(db, f"SELECT case_number, decision_date FROM perm_cases "
                                   f"WHERE case_number IN ({marks}) AND +status = 'certified'", part):
            if d:
                dol[str(n)] = str(d)[:10]
        for n, at in query_rows(db, f"SELECT case_number, MIN(changed_at) FROM perm_case_events "
                                    f"WHERE case_number IN ({marks}) AND +to_status = 'CERTIFIED' GROUP BY case_number", part):
            seen[str(n)] = et_date(int(at))
    t = tally(saved, dol, seen)
    print(f"Saved PERM cases with a certification day: {t['withDay']:,}")
    print(f"  DOL's own day, by its file:                         {t['matchesDol']:,}")
    print(f"  the day we saw it, and DOL's file has another day:  {t['seenNotDol']:,}   (to correct from the file)")
    print(f"  the day we saw it, not in DOL's file yet:           {t['seenDolUnknown']:,}   (wait for its next file)")
    print(f"  another day than DOL's file, not the day we saw it: {t['otherNotDol']:,}   (typed: the person's own)")
    print(f"  neither: typed, and not in DOL's file yet:          {t['otherDolUnknown']:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

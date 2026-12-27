"""What each USCIS status change amounts to, and the changes of each day by kind (scripts/data/uscis_move_kinds.json).

A bare count of changes reads a day USCIS moved thousands of files to its electronic system as a busy one: on Dec 22 2026,
4,975 of the 12,420 changes the sample saw were "Case Migrated To ELIS", with nothing decided. So a change that isn't a
step is its own kind here, and the chart draws it apart.
"""

from __future__ import annotations

import json
from pathlib import Path

TABLE = json.loads((Path(__file__).parent / "data" / "uscis_move_kinds.json").read_text())
KINDS: list[str] = [k["key"] for k in TABLE["kinds"]]


def move_kind(from_grp: str | None, to_grp: str, to_status: str) -> str:
    """The kind of one change. A title that's never a step ('paper') is one wherever the case came from; otherwise a
    change into another group is that group's kind, except a waiting case's own steps, which their titles name."""
    named = TABLE["titles"].get(to_status)
    if named == "paper":
        return named
    if from_grp != to_grp and to_grp != "waiting":
        return TABLE["into"].get(to_grp, "moved")
    # Inside one group, a status no list names and no default covers is the same outcome in other words.
    return named or TABLE["within"].get(to_grp, "paper")


def daily_moves(rows_by_day: dict[str, list], floor: int) -> dict[str, list[list[int]]]:
    """{form: [[changes of each kind, in KINDS order] a day]} for days in order, from each day's (form, from group,
    to group, to status, count) rows. "" is every form together; a form under `floor` changes in all is left out."""
    days = sorted(rows_by_day)
    out: dict[str, list[list[int]]] = {"": [[0] * len(KINDS) for _ in days]}
    for i, day in enumerate(days):
        for form, from_grp, to_grp, to_status, n in rows_by_day[day]:
            k = KINDS.index(move_kind(from_grp, str(to_grp), str(to_status)))
            for key in {"", str(form or "")}:
                out.setdefault(key, [[0] * len(KINDS) for _ in days])[i][k] += int(n)
    return {f: v for f, v in sorted(out.items()) if f == "" or sum(map(sum, v)) >= floor}

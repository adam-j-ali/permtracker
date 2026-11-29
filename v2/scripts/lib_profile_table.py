"""A table of one row per employer spelling, kept equal to what a builder added up: only changed rows are written.

Used by the builders that add an employer's rows up once after a load instead of at every page render
(build_lca_profile.py, build_seasonal_profile.py). A run compares what it added up with what the table holds, writes
the changed rows 200 to a statement, then removes the spellings no longer held: a run that stops part way leaves the
old rows, never an empty table, and a rerun writes nothing.
"""
from __future__ import annotations

from lib_db import stmt

BATCH = 200


def norm(v):
    """libSQL may hand integers back as text: one normaliser for both sides of the comparison."""
    if v is None or v == "":
        return None
    try:
        return int(v)
    except (TypeError, ValueError):
        return str(v)


def changed_writes(table: str, key: str, columns: list[str], want: dict[str, tuple], held: dict[str, tuple],
                   batch: int = BATCH) -> list[list[dict]]:
    """Changed rows upserted `batch` to a statement, then keys no longer held removed, `batch` at a time."""
    changed = [(k, *vals) for k, vals in sorted(want.items()) if held.get(k) != vals]
    gone = sorted(set(held) - set(want))
    out: list[list[dict]] = []
    marks = "(" + ",".join("?" * (len(columns) + 1)) + ")"
    updates = ", ".join(f"{c} = excluded.{c}" for c in columns)
    for i in range(0, len(changed), batch):
        part = changed[i:i + batch]
        out.append([stmt(
            f"INSERT INTO {table} ({key}, {', '.join(columns)}) VALUES " + ",".join([marks] * len(part))
            + f" ON CONFLICT ({key}) DO UPDATE SET {updates}", [v for row in part for v in row])])
    for i in range(0, len(gone), batch):
        part = gone[i:i + batch]
        out.append([stmt(f"DELETE FROM {table} WHERE {key} IN ({','.join('?' * len(part))})", part)])
    return out

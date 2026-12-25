#!/usr/bin/env python3
"""Reads of DOL's and USCIS's published files, kept between runs on the server.

A published table changes only when one of its files loads, a few days a year, while the case sweeps rebuild the
employer map, the H-1B cities and the wage sources up to ten times a day. Each pass grouped every row of those tables
again: 294 of the LCA database's 435 seconds in one afternoon, for a map that changed 236 rows (Dec 22 2026).

`kept_rows` returns a read's rows from a file when nothing has loaded since they were read, and reads the table when
something has. `kept_build` says the same of a whole builder whose inputs are all published files. Three things end a
kept copy: a loader that wrote (or failed part way) after the read began, a change in the statement or the builder's
code, and KEEP_HOURS, so a write nobody recorded is picked up within a day.

Kept only where the folder exists: PT_KEPT_READS, or `health/kept-reads` beside the server's checkout. Anywhere else
(a GitHub runner, a laptop, a test) every read goes to the table, as before.
"""
from __future__ import annotations

import functools
import gzip
import hashlib
import json
import os
import pathlib
import sys
import time
from typing import Callable

from lib_db import rows_of

KEEP_HOURS = 20
# Everything that writes a published table. The PERM corpus load records its last step, `ingest_perm_history.py --current`.
LOADERS = ("ingest_flag_disclosure.py%", "ingest_perm_history.py%", "ingest_uscis_h1b_hub.py%", "ingest_uscis_h2a_hub.py%", "ingest_h1b_lottery_foia.py%")


def folder() -> pathlib.Path | None:
    """Where the copies are kept, or None where none are."""
    asked = os.environ.get("PT_KEPT_READS")
    if asked is not None:
        return pathlib.Path(asked) if asked else None
    health = pathlib.Path(__file__).resolve().parents[3] / "health"
    return health / "kept-reads" if health.is_dir() and os.access(health, os.W_OK) else None


def loaded_since(db, at_ms: int) -> bool:
    """Whether a loader wrote anything, or stopped part way, after `at_ms`. A question that fails counts as yes."""
    try:
        marks = " OR ".join("script LIKE ?" for _ in LOADERS)
        rows = rows_of(db.execute(
            f"SELECT COUNT(*) FROM ingest_runs WHERE finished_at >= ? AND (status <> 'ok' OR rows_written IS NULL "
            f"OR rows_written > 0) AND ({marks})", [at_ms, *LOADERS]))
        return int(rows[0][0] or 0) > 0
    except Exception:  # noqa: BLE001 (no history to read: never trust a copy)
        return True


def _read(path: pathlib.Path) -> dict | None:
    try:
        with gzip.open(path, "rt", encoding="utf-8") as f:
            doc = json.load(f)
        return doc if isinstance(doc, dict) else None
    except (OSError, EOFError, ValueError):
        return None


def _write(path: pathlib.Path, doc: dict) -> None:
    """Whole or not at all: a run cut off here leaves the older copy."""
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_name(f"{path.name}.{os.getpid()}")
        with gzip.open(part, "wt", encoding="utf-8", compresslevel=3) as f:
            json.dump(doc, f, separators=(",", ":"))
        part.replace(path)
    except OSError as e:
        print(f"  the copy wasn't kept ({e.__class__.__name__}); the next run reads the table again", flush=True)


def _stands(db, doc: dict | None, version: str) -> bool:
    if not doc or doc.get("version") != version or not isinstance(doc.get("at"), int):
        return False
    age = time.time() * 1000 - doc["at"]
    return 0 <= age < KEEP_HOURS * 3_600_000 and not loaded_since(db, doc["at"])


def kept_rows(db, name: str, statement: str, read: Callable[[], list]) -> list:
    """`read()`'s rows, or the copy kept under `name`. `statement` is what the read asks: a changed one reads again."""
    where = folder()
    if where is None:
        return read()
    path = where / f"{name}.json.gz"
    version = hashlib.sha1(statement.encode()).hexdigest()
    doc = _read(path)
    if _stands(db, doc, version) and isinstance(doc.get("rows"), list):
        return doc["rows"]
    at = int(time.time() * 1000)
    rows = [list(r) for r in read()]
    # An empty table is a fault or a first load, never worth remembering.
    if rows:
        _write(path, {"version": version, "at": at, "rows": rows})
    return rows


@functools.lru_cache(maxsize=1)
def code_in_use() -> str:
    """One checksum over every script this run has loaded, so a change to a shared rule rebuilds too.

    Taken once, when a build first asks whether the last one stands. The first database read loads lib_local_db.py, so
    a checksum taken again at the end never matched the next run's start, and no build was ever kept (Dec 25 2026: the
    H-1B cities were rebuilt 14 times in two days, 4 minutes each, for no change).
    """
    here = pathlib.Path(__file__).resolve().parent
    files = {pathlib.Path(f).resolve() for m in list(sys.modules.values()) if (f := getattr(m, "__file__", None))}
    h = hashlib.sha1()
    for f in sorted(p for p in files if p.parent == here):
        h.update(f.name.encode() + f.read_bytes())
    return h.hexdigest()


def kept_build(db, name: str) -> bool:
    """Whether the last build of `name` still stands: same code, nothing loaded since, less than KEEP_HOURS old."""
    where = folder()
    return where is not None and _stands(db, _read(where / f"built-{name}.json.gz"), code_in_use())


def remember_build(name: str, started: float) -> None:
    """After a build that checked out: the next run may stand on it."""
    where = folder()
    if where is not None:
        _write(where / f"built-{name}.json.gz", {"version": code_in_use(), "at": int(started * 1000)})

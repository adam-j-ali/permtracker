#!/usr/bin/env python3
"""Reads of DOL's and USCIS's published files, kept between runs on the server.

A published table changes only when one of its files loads, a few days a year, while the case sweeps rebuild the
employer map, the H-1B cities and the wage sources up to ten times a day. Each pass grouped every row of those tables
again: 294 of the LCA database's 435 seconds in one afternoon, for a map that changed 236 rows (Dec 22 2026).

`kept_rows` returns a read's rows from a file when nothing has loaded since they were read, and reads the table when
something has. `kept_build` says the same of a whole builder whose inputs are all published files. Three things end a
kept copy: a loader that wrote (or failed part way) after the read began, a change in the statement or the builder's
own rules, and KEEP_HOURS, so a write nobody recorded is picked up within a day.

Kept only where the folder exists: PT_KEPT_READS, or `health/kept-reads` beside the server's checkout. Anywhere else
(a GitHub runner, a laptop, a test) every read goes to the table, as before.
"""
from __future__ import annotations

import gzip
import hashlib
import inspect
import json
import os
import pathlib
import re
import sys
import time
import types
from typing import Callable

from lib_db import rows_of

KEEP_HOURS = 20
# Everything that writes a published table. The PERM corpus load records its last step, `ingest_perm_history.py --current`.
LOADERS = ("ingest_flag_disclosure.py%", "ingest_perm_history.py%", "ingest_uscis_h1b_hub.py%", "ingest_uscis_h2a_hub.py%", "ingest_h1b_lottery_foia.py%")
# The H-1B application files alone, their older years' totals included.
LCA_LOADERS = ("ingest_flag_disclosure.py --program lca%",)


def folder() -> pathlib.Path | None:
    """Where the copies are kept, or None where none are."""
    asked = os.environ.get("PT_KEPT_READS")
    if asked is not None:
        return pathlib.Path(asked) if asked else None
    health = pathlib.Path(__file__).resolve().parents[3] / "health"
    return health / "kept-reads" if health.is_dir() and os.access(health, os.W_OK) else None


def loaded_since(db, at_ms: int, loaders: tuple[str, ...] = LOADERS) -> bool:
    """Whether one of `loaders` wrote anything, or stopped part way, after `at_ms`. A question that fails counts as yes."""
    try:
        marks = " OR ".join("script LIKE ?" for _ in loaders)
        rows = rows_of(db.execute(
            f"SELECT COUNT(*) FROM ingest_runs WHERE finished_at >= ? AND (status <> 'ok' OR rows_written IS NULL "
            f"OR rows_written > 0) AND ({marks})", [at_ms, *loaders]))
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


def _stands(db, doc: dict | None, version: str, hours: float, loaders: tuple[str, ...]) -> bool:
    if not doc or doc.get("version") != version or not isinstance(doc.get("at"), int):
        return False
    age = time.time() * 1000 - doc["at"]
    return 0 <= age < hours * 3_600_000 and not loaded_since(db, doc["at"], loaders)


def kept_rows(db, name: str, statement: str, read: Callable[[], list], *, hours: float = KEEP_HOURS,
              loaders: tuple[str, ...] = LOADERS) -> list:
    """`read()`'s rows, or the copy kept under `name`. `statement` is what the read asks: a changed one reads again.
    `loaders` are the ones that write the table it reads, and `hours` how long a copy may stand with none of them run."""
    where = folder()
    if where is None:
        return read()
    path = where / f"{name}.json.gz"
    version = hashlib.sha1(statement.encode()).hexdigest()
    doc = _read(path)
    if _stands(db, doc, version, hours, loaders) and isinstance(doc.get("rows"), list):
        return doc["rows"]
    at = int(time.time() * 1000)
    rows = [list(r) for r in read()]
    # An empty table is a fault or a first load, never worth remembering.
    if rows:
        _write(path, {"version": version, "at": at, "rows": rows})
    return rows


def _held(value) -> str:
    """A constant as text that is the same in every run: a set prints in a different order each time."""
    if isinstance(value, dict):
        return "{" + ",".join(f"{_held(k)}:{_held(v)}" for k, v in value.items()) + "}"
    if isinstance(value, (set, frozenset)):
        return "(" + ",".join(sorted(_held(v) for v in value)) + ")"
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(_held(v) for v in value) + "]"
    if isinstance(value, re.Pattern):
        return f"{value.pattern!r}/{value.flags}"
    if isinstance(value, pathlib.Path):
        # A data file the rules read, by what it holds.
        return hashlib.sha1(value.read_bytes()).hexdigest() if value.is_file() else value.name
    return repr(value) if isinstance(value, (str, bytes, int, float, bool, type(None))) else ""


def _names(code) -> set[str]:
    """Every global a function's code mentions, the functions written inside it included."""
    return set(code.co_names).union(*(_names(c) for c in code.co_consts if isinstance(c, types.CodeType)))


# How a builder reads and records, never what it works out: a change here is no reason to build again.
PLUMBING = ("lib_db", "lib_local_db", "lib_kept_reads")


def rules_of(*builders: Callable) -> str:
    """One checksum over a builder's own rules: these functions, every function of our scripts they call, and the
    constants and data files those use. A change anywhere else, in a script it only shares a name with, isn't one.

    Until Dec 26 2026 it covered every script the run had loaded, so an edit to any shared script read 253 seconds of
    the H-1B files again for the same page.
    """
    here = pathlib.Path(__file__).resolve().parent
    seen: dict[str, str] = {}
    todo = [inspect.unwrap(b) for b in builders]
    while todo:
        fn = todo.pop()
        at = f"{fn.__module__}.{fn.__qualname__}"
        if at in seen:
            continue
        seen[at] = inspect.getsource(fn)
        if isinstance(fn, type):
            # A method Python wrote itself (a dataclass's) has no text of its own; the class's text says it all.
            todo += [f for f in vars(fn).values() if isinstance(f, types.FunctionType) and not f.__code__.co_filename.startswith("<")]
            continue
        for name in _names(fn.__code__):
            if name not in fn.__globals__:
                continue
            value = fn.__globals__[name]
            value = inspect.unwrap(value) if callable(value) else value
            if isinstance(value, (types.FunctionType, type)):
                home = getattr(sys.modules.get(value.__module__), "__file__", None)
                if value.__module__ not in PLUMBING and home and pathlib.Path(home).resolve().parent == here:
                    todo.append(value)
            else:
                seen[f"{fn.__module__}:{name}"] = _held(value)
    return hashlib.sha1("\n".join(f"{at}\n{seen[at]}" for at in sorted(seen)).encode()).hexdigest()


def kept_build(db, name: str, rules: str, loaders: tuple[str, ...] = LOADERS) -> bool:
    """Whether the last build of `name` still stands: the same `rules` (rules_of), nothing loaded since, less than
    KEEP_HOURS old."""
    where = folder()
    return where is not None and _stands(db, _read(where / f"built-{name}.json.gz"), rules, KEEP_HOURS, loaders)


def remember_build(name: str, started: float, rules: str) -> None:
    """After a build that checked out: the next run may stand on it."""
    where = folder()
    if where is not None:
        _write(where / f"built-{name}.json.gz", {"version": rules, "at": int(started * 1000)})

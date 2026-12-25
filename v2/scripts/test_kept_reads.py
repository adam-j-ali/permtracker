#!/usr/bin/env python3
"""Kept reads of the published files (lib_kept_reads.py): a copy stands only while nothing has loaded, the statement
and the code are the same, and it's under a day old; and the employer map is the same with a copy as without one."""
from __future__ import annotations

import gzip
import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_employer_map as bem  # noqa: E402
import lib_kept_reads as kept  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402
from test_employer_map import seed  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"{'ok  ' if ok else 'FAIL'} {name}: {got!r}" + ("" if ok else f" (want {want!r})"))
    if not ok:
        FAILED.append(name)


RUNS = "CREATE TABLE ingest_runs (script TEXT, status TEXT, rows_written INTEGER, finished_at INTEGER)"


def ran(db, script: str, status: str, n: int | None, at: int) -> None:
    db.execute("INSERT INTO ingest_runs VALUES (?,?,?,?)", [script, status, n, at])


def age(path: pathlib.Path, hours: float) -> None:
    doc = json.load(gzip.open(path, "rt"))
    doc["at"] -= int(hours * 3_600_000)
    json.dump(doc, gz := gzip.open(path, "wt"))
    gz.close()


def main() -> int:
    asked: list[int] = []

    def read() -> list:
        asked.append(1)
        return [["acme", "Acme", 3]]

    with tempfile.TemporaryDirectory() as d:
        os.environ["PT_KEPT_READS"] = d
        db = SqliteTurso()
        db.script([RUNS])
        path = pathlib.Path(d) / "t.json.gz"
        first = kept.kept_rows(db, "t", "S1", read)
        check("the second read comes from the copy", (kept.kept_rows(db, "t", "S1", read) == first, len(asked)), (True, 1))
        now = int(time.time() * 1000) + 5
        ran(db, "ingest_flag_disclosure.py --program lca", "ok", 0, now)
        kept.kept_rows(db, "t", "S1", read)
        check("a load that found the same file leaves it standing", len(asked), 1)
        ran(db, "ingest_case_status_direct.py --full", "ok", 900, now)
        kept.kept_rows(db, "t", "S1", read)
        check("a sweep of the live tables leaves it standing", len(asked), 1)
        ran(db, "ingest_flag_disclosure.py --program lca", "ok", 12, now)
        kept.kept_rows(db, "t", "S1", read)
        check("a load that wrote ends it", len(asked), 2)
        db.execute("DELETE FROM ingest_runs", [])
        ran(db, "ingest_perm_history.py --current", "failed", 0, int(time.time() * 1000) + 5)
        kept.kept_rows(db, "t", "S1", read)
        check("a load that stopped part way ends it", len(asked), 3)
        db.execute("DELETE FROM ingest_runs", [])
        kept.kept_rows(db, "t", "S2", read)
        check("another statement reads again", len(asked), 4)
        age(path, kept.KEEP_HOURS + 1)
        kept.kept_rows(db, "t", "S2", read)
        check("a copy a day old reads again", len(asked), 5)
        path.write_bytes(b"cut off")
        kept.kept_rows(db, "t", "S2", read)
        check("a damaged copy reads again", len(asked), 6)
        db.execute("DROP TABLE ingest_runs", [])
        kept.kept_rows(db, "t", "S2", read)
        check("with no history of loads, the table is read", len(asked), 7)
        db.script([RUNS])
        kept.kept_rows(db, "none", "S", lambda: [])
        check("an empty read is never kept", (pathlib.Path(d) / "none.json.gz").exists(), False)

        check("no build is remembered yet", kept.kept_build(db, "b"), False)
        kept.remember_build("b", time.time())
        check("the same code and no load: it stands", kept.kept_build(db, "b"), True)
        # A run loads more scripts as it goes (the first database read brings one in): the fingerprint it ends with is
        # the one it began with, or the next run would never find the build standing.
        kept.code_in_use.cache_clear()
        kept.kept_build(db, "late")
        late = pathlib.Path(kept.__file__).with_name("lib_wilson.py")
        spec = importlib.util.spec_from_file_location("loaded_late", late)
        sys.modules["loaded_late"] = importlib.util.module_from_spec(spec)
        kept.remember_build("late", time.time())
        del sys.modules["loaded_late"]
        kept.code_in_use.cache_clear()
        check("a script loaded part way leaves the build standing", kept.kept_build(db, "late"), True)
        real, kept.code_in_use = kept.code_in_use, lambda: "other"
        check("changed code rebuilds", kept.kept_build(db, "b"), False)
        kept.code_in_use = real

    # The map built from kept rows is the map built from the tables, and a new live filing still reaches it.
    with tempfile.TemporaryDirectory() as d:
        os.environ["PT_KEPT_READS"] = ""
        db = seed()
        db.script([RUNS])
        plain = (bem.read_sources(db), bem.read_firm_sources(db))
        os.environ["PT_KEPT_READS"] = d
        cold = (bem.read_sources(db), bem.read_firm_sources(db))
        warm = (bem.read_sources(db), bem.read_firm_sources(db))
        check("the first kept run reads the same", cold == plain, True)
        check("the second one, from the copies, too", warm == plain, True)
        check("the published tables are kept, the live ones never",
              sorted(p.name for p in pathlib.Path(d).iterdir() if "status" in p.name or "recent" in p.name), [])
        db.execute("INSERT INTO lca_case_status (case_number, filing_date, employer_name, employer_slug, fetched_at) "
                   "VALUES ('I-200-26350-000001', '2026-12-16', 'Brand New Co', 'brand-new-co', 1797900000000)", [])
        check("a live filing by a new employer is in the next map", "brand-new-co" in bem.read_sources(db), True)
    os.environ.pop("PT_KEPT_READS")
    check("on this machine nothing is kept unless asked", kept.folder(), None)
    print("FAILED: " + ", ".join(FAILED) if FAILED else "all kept-read tests passed")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())

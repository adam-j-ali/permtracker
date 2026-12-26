#!/usr/bin/env python3
"""Kept reads of the published files (lib_kept_reads.py): a copy stands only while nothing has loaded, the statement
and the code are the same, and it's under a day old; and the employer map is the same with a copy as without one."""
from __future__ import annotations

import gzip
import json
import os
import pathlib
import shutil
import subprocess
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


HERE = pathlib.Path(__file__).resolve().parent


def probe_rules() -> None:
    """The H-1B cities' checksum, taken from a copy of these scripts by a fresh Python each time: it moves with the
    builder's own rules, wherever they live, and with nothing else."""
    with tempfile.TemporaryDirectory() as d:
        there = pathlib.Path(d)
        for f in HERE.glob("*.py"):
            shutil.copy(f, there)
        (there / "data").symlink_to(HERE / "data")

        def rules() -> str:
            # No compiled copies: an edit of the same length in the same second would run the old one.
            out = subprocess.run([sys.executable, "-B", "-c", "import build_lca_cities as b\nprint(b.rules_of(b.read, b.plan, b.write_diff))"],
                                 cwd=there, capture_output=True, text=True, env={**os.environ, "PYTHONPATH": d})
            return out.stdout.strip() or out.stderr[-300:]

        def edited(script: str, old: str, new: str) -> str:
            f = there / script
            text = f.read_text()
            if old not in text:
                return f"{old!r} is no longer in {script}: write the probe again"
            f.write_text(text.replace(old, new, 1))
            got = rules()
            f.write_text(text)
            return got

        base = rules()
        check("the checksum is one, and the same in another run", (len(base), rules() == base), (40, True))
        for what, script, old, new in (
            ("another rule in a script it shares", "build_entity_detail.py", "Not a code in Census's NAICS lists", "No such code"),
            ("how the database is read", "lib_db.py", "def record_run(", "SPARE = 1\n\n\ndef record_run("),
            ("a script it never calls", "lib_wilson.py", "import ", "import os  # noqa\nimport "),
        ):
            check(f"{what} leaves the build standing", edited(script, old, new), base)
        for what, script, old, new in (
            ("its own floor", "build_lca_cities.py", "FLOOR = 20", "FLOOR = 25"),
            ("the city key it takes from another script", "build_entity_detail.py", 'city.replace(".", " ")', 'city.replace(",", " ")'),
            ("a helper of a helper", "build_entity_detail.py", "p.capitalize() for p", "p.title() for p"),
            ("a constant two scripts away", "lib_slugs.py", "SLUG_MAX_LEN = ", "SLUG_MAX_LEN = 1 + "),
        ):
            got = edited(script, old, new)
            check(f"{what} rebuilds", (len(got), got != base), (40, True))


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

        # A read of the H-1B files stands through a load of any other file, and for as long as its reader says.
        asked.clear()
        lca = {"hours": 7 * 24, "loaders": kept.LCA_LOADERS}
        kept.kept_rows(db, "h1b", "S", read, **lca)
        ran(db, "ingest_perm_history.py --current", "ok", 40, int(time.time() * 1000) + 5)
        age(pathlib.Path(d) / "h1b.json.gz", kept.KEEP_HOURS + 1)
        kept.kept_rows(db, "h1b", "S", read, **lca)
        check("another file's load and a day's age leave it standing", len(asked), 1)
        ran(db, "ingest_flag_disclosure.py --program lca --fy 2026", "ok", 7, int(time.time() * 1000) + 5)
        kept.kept_rows(db, "h1b", "S", read, **lca)
        check("its own file's load ends it", len(asked), 2)
        db.execute("DELETE FROM ingest_runs", [])

        check("no build is remembered yet", kept.kept_build(db, "b", "R1"), False)
        kept.remember_build("b", time.time(), "R1")
        check("the same rules and no load: it stands", kept.kept_build(db, "b", "R1"), True)
        check("changed rules rebuild", kept.kept_build(db, "b", "R2"), False)

    probe_rules()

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

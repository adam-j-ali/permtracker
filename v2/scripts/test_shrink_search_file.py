"""The replaced parts of the case index's file go only once their replacements are whole, and only free pages are given
back: everything else reads as it did."""
from __future__ import annotations

import pathlib
import sqlite3
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_case_index as bci  # noqa: E402
import shrink_search_file as shrink  # noqa: E402
from lib_local_db import open_search_file  # noqa: E402

failures: list[str] = []
ROWS = 60_000


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"  {'ok  ' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n        got  {got!r}\n        want {want!r}"))
    if not ok:
        failures.append(name)


def seeded(path: pathlib.Path) -> None:
    """A file with the old receipts beside the new layout, each of its replaced parts there, and cases to keep."""
    conn = open_search_file(path)
    schema = bci.receipts_schema()
    for sql in [*schema["tables"], *schema["indexes"]]:
        conn.execute(sql)
    for table in (bci.MAIN_TABLE, bci.LCA_TABLE):
        conn.execute(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY, program TEXT, word TEXT)")
        conn.execute(f"CREATE TABLE {table}_slim (id INTEGER PRIMARY KEY)")
    old = shrink.OLD_RECEIPTS
    columns = [n.removeprefix(f"{old}_") for kind, n in shrink.REPLACED if kind == "INDEX" and n.startswith(old)]
    conn.execute(f"CREATE TABLE {old} (case_number TEXT PRIMARY KEY, {', '.join(f'"{c}" TEXT' for c in columns)})")
    for name in ("counts", "daily"):
        conn.execute(f"CREATE TABLE {old}_{name} (n INTEGER)")
    for table in (bci.MAIN_TABLE, bci.LCA_TABLE):
        conn.execute(f"CREATE TABLE {table}_groups (id INTEGER PRIMARY KEY)")
    for kind, name in shrink.REPLACED:
        table = next(t for t in (old, bci.MAIN_TABLE, bci.LCA_TABLE) if name.startswith(t))
        if kind == "INDEX":
            conn.execute(f'CREATE INDEX {name} ON {table} ("{name.removeprefix(f"{old}_") if table == old else "program"}")')
        elif kind == "TRIGGER":
            conn.execute(f"CREATE TRIGGER {name} AFTER DELETE ON {table} BEGIN SELECT 1; END")
    # Written in turn, so the pages that go lie between the ones that stay.
    conn.execute("BEGIN")
    for i in range(ROWS):
        conn.execute(f"INSERT INTO {old} VALUES (?{', ?' * len(columns)})", [f"TST{i:010d}", *(f"{c} {i % 97}" for c in columns)])
        conn.execute(f"INSERT INTO {bci.LCA_TABLE} VALUES (?, 'lca', ?)", [i, f"word {i}"])
    conn.execute(f"INSERT INTO {old}_counts VALUES (?)", [ROWS])
    conn.execute("COMMIT")
    conn.close()


def run(path: pathlib.Path, *args: str) -> tuple[int, str]:
    said: list[str] = []
    return shrink.main([str(path), *args], log=said.append), "\n".join(said)


def kept(path: pathlib.Path) -> tuple:
    conn = sqlite3.connect(path)
    try:
        return (conn.execute("PRAGMA integrity_check").fetchone()[0], conn.execute(f"SELECT COUNT(*), SUM(id), MAX(word) FROM {bci.LCA_TABLE}").fetchone())
    finally:
        conn.close()


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "search.db"
        seeded(path)
        before, whole = kept(path), path.stat()
        code, said = run(path, "--apply")
        check("nothing goes while the new layout holds fewer receipts", (code, f"holds 0 receipts, {shrink.OLD_RECEIPTS} {ROWS:,}" in said), (1, True))

        conn = open_search_file(path)
        conn.execute(f"INSERT INTO {bci.RECEIPT_TABLE}_counts ({', '.join(bci.COUNTED_BY[bci.RECEIPT_TABLE])}, n) VALUES ('uscis', 'open', '', '', 'TST', ?)", [ROWS])
        code, said = run(path)
        check("without --apply it only says what would go", (code, all(n in said for _, n in shrink.REPLACED), {n for _, n in shrink.REPLACED} <= shrink.names(conn)), (0, True, True))

        # A search that began before the drops reads the old pages until it ends.
        reader = sqlite3.connect(path, isolation_level=None)
        reader.execute("BEGIN")
        reader.execute(f"SELECT COUNT(*) FROM {shrink.OLD_RECEIPTS}").fetchone()
        tries, shrink.FOLD_TRIES = shrink.FOLD_TRIES, 1
        opened, shrink.open_search_file = shrink.open_search_file, impatient
        try:
            code, said = run(path, "--apply")
        finally:
            shrink.FOLD_TRIES, shrink.open_search_file = tries, opened
        check("a search begun before the drops still reads every old receipt",
              (code, reader.execute(f"SELECT COUNT(*), COUNT(DISTINCT status) FROM {shrink.OLD_RECEIPTS} NOT INDEXED").fetchone()), (1, (ROWS, 97)))
        reader.close()

        code, said = run(path, "--apply")
        now = path.stat()
        check("each replaced part is gone", (code, {n for _, n in shrink.REPLACED} & shrink.names(conn)), (0, set()))
        check("its space is back on the disk, the file as long as it was", (now.st_blocks < whole.st_blocks / 2, now.st_size >= whole.st_size), (True, True))
        check("and everything else is as it was", kept(path), before)
        conn.execute(f"INSERT INTO {bci.LCA_TABLE} SELECT id + {ROWS}, program, word FROM {bci.LCA_TABLE}")
        check("the pages given back are written again as any other", kept(path)[1][0], 2 * ROWS)
        check("a sound file still", kept(path)[0], "ok")
        conn.close()
    print("\nall checks passed" if not failures else f"\n{len(failures)} failed: {failures}")
    return 1 if failures else 0


def impatient(path) -> sqlite3.Connection:
    conn = open_search_file(path)
    conn.execute("PRAGMA busy_timeout=100")
    return conn


if __name__ == "__main__":
    sys.exit(main())

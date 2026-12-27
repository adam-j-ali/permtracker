"""Every immigration court case as a row: the case file ingest_eoir_courts.py writes beside its counts.

WHAT IT HOLDS. One row for each decision of the ten fiscal years the counts cover (DECIDED) and one for each case still
waiting on the file's date (WAITING), about 7.5 million for the Dec 1 2026 file, in a SQLite file of its own
(DATABASE_COURTS_LOCAL_PATH) that the site opens read-only (src/lib/db/localReads.ts) and no database server holds. It's
rebuilt whole from EOIR's file every month, so it has no backup.

WHAT IT NEVER HOLDS: EOIR's case and proceeding ids, language, sex, birth date, entry date, city, state, zip,
detention place, attorney, and whether asylum was asked for. The columns are the ones in COLUMNS and no others; a row's
number is our own, given in day order and then by the row's own fields, so it says nothing of where EOIR's file had it.

HOW IT'S LAID OUT, so a page of rows is quick and the file small:
- A day is a whole number of days since Jan 1 1970 (dayNumber in convex/lib/time.ts). A court, a judge, a nationality, a
  custody code, a case type, an outcome and a decision are each a small number, given in the order of their names, so
  sorting by the number sorts by the name; CODES holds each number's code and name, so a row reads whole from one
  month's file. 0 is "none recorded". An outcome keeps the order the counts list them in.
- DECIDED is numbered oldest decision first. WAITING is numbered soonest hearing first: the hearings ahead of the file's
  date in order, then the ones already past from the newest back, then the cases with no hearing day. An index on the
  court, the judge or the nationality alone is therefore in day order too, and "the last row seen" is a row number.
- DAYS gives each day's first row number and how many rows it has, so a range of days is a range of row numbers.

HOW IT'S WRITTEN. Rows are staged as they stream, then sorted into a new file beside the live one, indexed, and held
against the counts: the decided rows, grouped by every dimension the counts have, must be the counts exactly, year by
year, and the waiting rows must be each court's pending cases (`check`). Only then is the file renamed over the live
one, which a reader notices on its next read. Anything short of that leaves last month's file in place, and `clear`
takes the unfinished one away.
"""
from __future__ import annotations

import datetime as dt
import os
import shutil
import sqlite3
from collections import Counter
from pathlib import Path
from typing import Iterable

# Where the live file is, on the machine that writes it and the one that reads it.
PATH_SETTING = "DATABASE_COURTS_LOCAL_PATH"

DECIDED = "eoir_cases_decided"
WAITING = "eoir_cases_waiting"
CODES = "eoir_case_codes"
DAYS = "eoir_case_days"
ABOUT = "eoir_case_file"
TABLES = (DECIDED, WAITING, CODES, DAYS, ABOUT)

# The values stored as small numbers, and the columns of each table after its row number.
CODED = ("court", "judge", "nationality", "custody", "case_type", "outcome", "decision")
_BOTH = ("court", "judge", "nationality", "custody", "case_type", "represented", "received")
COLUMNS: dict[str, tuple[str, ...]] = {
    DECIDED: ("decided", *_BOTH, "hearing", "outcome", "decision", "absentia"),
    WAITING: ("hearing", *_BOTH),
}
# Each narrows a read on its own, and is in day order because the row numbers are.
INDEXED = ("court", "judge", "nationality")

UNIX_DAY = dt.date(1970, 1, 1).toordinal()
BATCH = 20_000
GIB = 1 << 30
# The server's own floor is 25 GB free (permtracker-prune); the file, its staging copy and the sort beside it come to
# about 1.5 GB, so a build starts only with room for that and some to spare.
MIN_FREE_BYTES = 28 * GIB
CACHE_KIB = 131_072
# Beside the live file while the next one is written: the new file, and the rows as they came.
UNFINISHED = (".next", ".staged")


class Mismatch(Exception):
    """The rows aren't the counts, or the file can't be written: the live file stays as it was."""


def unix_day(ordinal: int) -> int:
    return ordinal - UNIX_DAY


class Codes:
    """One dimension's codes as numbers from 1, in the order given; 0 is a blank. A code that isn't among them is
    numbered after them, in the order it's met."""

    def __init__(self, names: dict[str, str | None], ordered: Iterable[str]) -> None:
        self.names = names
        self.ids = {"": 0, **{code: i for i, code in enumerate(ordered, 1)}}
        self.held: set[str] = set()

    def id(self, code: str) -> int:
        self.held.add(code)
        got = self.ids.get(code)
        if got is None:
            got = self.ids[code] = len(self.ids)
        return got


def by_name(names: dict[str, str | None]) -> list[str]:
    return sorted((code for code in names if code), key=lambda code: ((names[code] or code).casefold(), code))


def room(path: Path) -> str | None:
    """Why there isn't room to build the file at `path`, or None."""
    free = shutil.disk_usage(path.parent).free
    if free >= MIN_FREE_BYTES:
        return None
    return f"{free / GIB:.1f} GB free beside {path}, under the {MIN_FREE_BYTES / GIB:.0f} GB the case file needs to start"


def built_for(path: Path) -> str | None:
    """The date of EOIR's file behind the live case file, or None when there's no whole one."""
    if not path.exists():
        return None
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        return str(conn.execute(f"SELECT as_of FROM {ABOUT}").fetchone()[0])
    except (sqlite3.Error, TypeError):
        return None
    finally:
        conn.close()


def clear(path: Path) -> None:
    """Nothing of an unfinished build left beside the live file, which isn't touched."""
    for suffix in UNFINISHED:
        path.with_name(path.name + suffix).unlink(missing_ok=True)


class CaseFile:
    """The next month's case file while it's written: stage the rows, `build`, `check`, then `swap`."""

    def __init__(self, path: Path, names: dict[str, dict[str, str | None]], outcomes: tuple[str, ...], as_of: str,
                 years: list[int]) -> None:
        """`names`: each coded dimension's codes and names but the outcomes', whose keys are given in their order."""
        self.path = path
        self.next, self.staged = (path.with_name(path.name + suffix) for suffix in UNFINISHED)
        self.as_of, self.years = as_of, years
        self.codes = {dim: Codes({}, outcomes) if dim == "outcome" else Codes(names[dim], by_name(names[dim]))
                      for dim in CODED}
        self.rows: dict[str, list[tuple]] = {DECIDED: [], WAITING: []}
        self.count = Counter()
        clear(path)
        # The sort's own temporary files stay on this disk: the server's /tmp is memory.
        os.environ["SQLITE_TMPDIR"] = str(path.parent)
        self.conn = self._open(self.next)
        self.conn.execute("ATTACH ? AS staged", (str(self.staged),))
        self.conn.execute("PRAGMA staged.journal_mode=OFF")
        self.conn.execute("PRAGMA staged.synchronous=OFF")
        for table, cols in COLUMNS.items():
            self.conn.execute(f"CREATE TABLE staged.{table} ({', '.join(cols)})")
            self.conn.execute(f"CREATE TABLE main.{table} (id INTEGER PRIMARY KEY, {', '.join(self._column(c) for c in cols)})")

    @staticmethod
    def _open(path: Path) -> sqlite3.Connection:
        # Written from nothing and thrown away on any failure, so it keeps no journal.
        conn = sqlite3.connect(str(path), isolation_level=None)
        for pragma in ("journal_mode=OFF", "synchronous=OFF", f"cache_size=-{CACHE_KIB}", "temp_store=FILE"):
            conn.execute(f"PRAGMA {pragma}")
        return conn

    @staticmethod
    def _column(name: str) -> str:
        return f"{name} INTEGER" + ("" if name in ("received", "hearing") else " NOT NULL")

    # ── Staging ──
    def decided(self, *, day: int, received: int | None, hearing: int | None, court: str, judge: str, nationality: str,
                custody: str, case_type: str, represented: int, outcome: str, decision: str, absentia: int) -> None:
        c = self.codes
        self._stage(DECIDED, (unix_day(day), c["court"].id(court), c["judge"].id(judge),
                              c["nationality"].id(nationality), c["custody"].id(custody), c["case_type"].id(case_type),
                              represented, received and unix_day(received), hearing and unix_day(hearing),
                              c["outcome"].id(outcome), c["decision"].id(decision), absentia))

    def waiting(self, *, received: int | None, hearing: int | None, court: str, judge: str, nationality: str,
                custody: str, case_type: str, represented: int) -> None:
        c = self.codes
        self._stage(WAITING, (hearing and unix_day(hearing), c["court"].id(court), c["judge"].id(judge),
                              c["nationality"].id(nationality), c["custody"].id(custody), c["case_type"].id(case_type),
                              represented, received and unix_day(received)))

    def _stage(self, table: str, row: tuple) -> None:
        batch = self.rows[table]
        batch.append(row)
        if len(batch) >= BATCH:
            self._flush(table)

    def _flush(self, table: str) -> None:
        batch = self.rows[table]
        if not batch:
            return
        self.conn.execute("BEGIN")
        self.conn.executemany(f"INSERT INTO staged.{table} VALUES ({', '.join('?' * len(COLUMNS[table]))})", batch)
        self.conn.execute("COMMIT")
        self.count[table] += len(batch)
        batch.clear()

    # ── Building ──
    def build(self) -> None:
        """The staged rows sorted into their tables, with the indexes, the codes and the days."""
        today = unix_day(dt.date.fromisoformat(self.as_of).toordinal())
        order = {DECIDED: "decided",
                 WAITING: f"hearing IS NULL, hearing < {today}, CASE WHEN hearing >= {today} THEN hearing ELSE -hearing END"}
        day = {DECIDED: "decided", WAITING: "hearing"}
        run = self.conn.execute
        run(f"CREATE TABLE {CODES} (dim TEXT NOT NULL, id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT, "
            "PRIMARY KEY (dim, id)) WITHOUT ROWID")
        run(f"CREATE TABLE {DAYS} (waiting INTEGER NOT NULL, day INTEGER NOT NULL, first_id INTEGER NOT NULL, "
            "n INTEGER NOT NULL, PRIMARY KEY (waiting, day)) WITHOUT ROWID")
        run(f"CREATE TABLE {ABOUT} (as_of TEXT NOT NULL, first_fy INTEGER NOT NULL, last_fy INTEGER NOT NULL, "
            "decided INTEGER NOT NULL, waiting INTEGER NOT NULL)")
        for table, cols in COLUMNS.items():
            self._flush(table)
            listed = ", ".join(cols)
            run("BEGIN")
            run(f"INSERT INTO main.{table} ({listed}) SELECT {listed} FROM staged.{table} ORDER BY {order[table]}, {listed}")
            run(f"INSERT INTO {DAYS} SELECT {int(table == WAITING)}, {day[table]}, MIN(id), COUNT(*) FROM main.{table} "
                f"WHERE {day[table]} IS NOT NULL GROUP BY {day[table]}")
            run("COMMIT")
            run(f"DROP TABLE staged.{table}")
            for col in INDEXED:
                run(f"CREATE INDEX {table}_{col} ON {table} ({col})")
        run("BEGIN")
        for dim, codes in self.codes.items():
            self.conn.executemany(f"INSERT INTO {CODES} VALUES (?, ?, ?, ?)",
                                  [(dim, codes.ids[code], code, codes.names.get(code)) for code in sorted(codes.held)])
        run(f"INSERT INTO {ABOUT} VALUES (?, ?, ?, ?, ?)",
            (self.as_of, self.years[0], self.years[-1], self.count[DECIDED], self.count[WAITING]))
        run("COMMIT")
        run("ANALYZE")

    def check(self, counted: Counter, dimensions: tuple[str, ...], pending: dict[str, int]) -> list[str]:
        """What differs between the rows and the figures counted beside them: every combination of the counts' own
        dimensions year by year, and each court's pending cases."""
        code_of = {dim: {i: code for code, i in codes.ids.items()} for dim, codes in self.codes.items()}
        plain = [d for d in dimensions if d != "fy"]
        got: Counter = Counter()
        # Fiscal years run Oct 1 to Sep 30, and the rows are in day order: one range of row numbers a year.
        for y in self.years:
            lo, hi = (unix_day(dt.date(*d).toordinal()) for d in ((y - 1, 10, 1), (y, 9, 30)))
            for *key, n in self.conn.execute(
                    f"SELECT {', '.join(plain)}, COUNT(*) FROM {DECIDED} WHERE decided BETWEEN ? AND ? "
                    f"GROUP BY {', '.join(plain)}", (lo, hi)):
                got[(y, *(code_of[d][v] if d in code_of else v for d, v in zip(plain, key, strict=True)))] += n
        problems = []
        for y in self.years:
            rows, want = (sum(n for key, n in c.items() if key[0] == y) for c in (got, counted))
            if rows != want:
                problems.append(f"FY{y} case rows: {rows:,} against {want:,} decisions counted")
            else:
                off = sum(1 for key in counted.keys() | got.keys() if key[0] == y and counted[key] != got[key])
                if off:
                    problems.append(f"FY{y} case rows: {off:,} combinations differ from the decision counts")
        whole = self.conn.execute(f"SELECT COUNT(*) FROM {DECIDED}").fetchone()[0]
        if whole != sum(got.values()):
            problems.append(f"{whole - sum(got.values()):,} decided rows outside the ten years")
        waits = {code_of["court"][c]: n for c, n in
                 self.conn.execute(f"SELECT court, COUNT(*) FROM {WAITING} GROUP BY court")}
        off_courts = [c for c in waits.keys() | pending.keys() if waits.get(c, 0) != pending.get(c, 0)]
        if off_courts:
            problems.append(f"waiting rows differ from the pending count at {len(off_courts)} courts, "
                            f"{sorted(off_courts)[0] or 'no code'} first")
        return problems

    # ── Putting it in place ──
    def swap(self) -> None:
        """The checked file renamed over the live one."""
        whole = self.conn.execute("PRAGMA main.quick_check(1)").fetchone()[0]
        self.conn.close()
        if whole != "ok":
            raise Mismatch(f"the new case file didn't read back whole: {whole}")
        with open(self.next, "rb") as f:
            os.fsync(f.fileno())
        os.replace(self.next, self.path)

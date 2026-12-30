"""The USCIS sample's receipts as the case index's file keeps them: small numbers, in 122 bytes a receipt with every
index where the words took 374 (Dec 27 2026, 31 million receipts: 3.8 GB for 11.7).

`uscis_receipts_packed` holds each receipt once, by its number. `uscis_receipts` is the view every reader reads: the same
receipts in words and days, beside the packed columns a search filters and sorts by. `uscis_receipts_words` holds each
status, form and kind once, under a number that keeps the words' own order, so a list sorted by the number is sorted by
the word. src/lib/search/receipts.ts writes a filter's values the same way; scripts/fixtures/receipts_schema.json, made
from here, is what its tests build.

OWNS: the packed columns, how each is written and read back, and the statements that make and write them.
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
from collections.abc import Iterable, Mapping, Sequence

from lib_db import query_rows, stmt

RECEIPTS = "uscis_receipts"
PACKED = f"{RECEIPTS}_packed"
WORDS = f"{RECEIPTS}_words"

STATUS_GROUPS: dict[str, int] = json.loads(
    (pathlib.Path(__file__).resolve().parent / "data" / "search_codes.json").read_text())["status_group"]

# A receipt's number: its three letters in base 26, then its ten digits. NAA0000000000 is 0, so every one from
# AAA0000000000 to ZZZ9999999999 fits the six bytes SQLite gives a whole number of that size.
DIGITS = 10**10
ZERO = 13 * 26 * 26 * DIGITS
EPOCH = dt.date(1970, 1, 1).toordinal()
DAY_S = 86_400

# The words' lists, each with the farthest number a word can take: a form fits one byte, a status two.
REACH = {"status": 32_767, "form": 127, "kind": 127}


def receipt_number(start: str) -> int:
    """The number of a receipt, or of the first one that starts with `start` (a center, a block, or nothing)."""
    a, b, c = (ord(x) - 65 for x in (start[:3] + "AAA")[:3])
    return ((a * 26 + b) * 26 + c) * DIGITS + int((start[3:] + "0" * 10)[:10]) - ZERO


def receipt_text(number: int) -> str:
    """The receipt a number stands for."""
    letters, digits = divmod(number + ZERO, DIGITS)
    return "".join(chr(65 + x) for x in (letters // 676, letters // 26 % 26, letters % 26)) + f"{digits:010d}"


def day_number(day: str | None) -> int | None:
    """An ISO day as the days since 1970."""
    return dt.date.fromisoformat(day).toordinal() - EPOCH if day else None


def _word(name: str) -> str:
    return f"(SELECT word FROM {WORDS} WHERE list = '{name}' AND id = {{r}}.{name}_id)"


def _day(column: str) -> str:
    return f"date({{r}}.{column} * {DAY_S}, 'unixepoch')"


_N = f"({{r}}.number + {ZERO})"
_TEXT = (f"char(65 + {_N} / {676 * DIGITS}, 65 + {_N} / {26 * DIGITS} % 26, 65 + {_N} / {DIGITS} % 26) "
         f"|| printf('%010d', {_N} % {DIGITS})")

# Each column a reader sees, read back from a packed row `{r}`.
UNPACKED: dict[str, str] = {
    "program": "'uscis'",
    "case_number": _TEXT,
    "status": _word("status"),
    "status_group": "CASE {r}.grp " + " ".join(f"WHEN {n} THEN '{g}'" for g, n in STATUS_GROUPS.items()) + " END",
    "is_final": "{r}.is_final",
    "filed_on": _day("filed"),
    "decided_on": _day("decided"),
    "decided_seen": "{r}.decided_seen",
    "form": _word("form"),
    "block": f"substr({_TEXT}, 1, {{r}}.block_length)",
    "moved_on": _day("moved"),
    "since_on": _day("since"),
    "checked_on": _day("checked"),
    "kind": _word("kind"),
    "sources": "'sample'",
    "updated_at": "{r}.written * 1000",
    "received_on": _day("received"),
}
# A receipt's three letters, which the counts are kept by and no reader is shown as a column.
_CENTER = f"substr({_TEXT}, 1, 3)"
# The packed column each one a count reads comes from (a program has none: every row is USCIS's).
PACKED_FROM = {"status_group": "grp", "form": "form_id", "filed_on": "filed", "decided_on": "decided", "center": "number"}

# The packed columns, the number first. A word's number is NUMERIC: a whole one takes a byte or two, and a half
# (number_between) is kept as it is.
PACKED_COLUMNS: dict[str, str] = {
    "number": "INTEGER NOT NULL PRIMARY KEY", "status_id": "NUMERIC", "grp": "INTEGER NOT NULL", "is_final": "INTEGER NOT NULL",
    "form_id": "NUMERIC", "kind_id": "NUMERIC", "block_length": "INTEGER", "filed": "INTEGER", "decided": "INTEGER",
    "decided_seen": "INTEGER", "moved": "INTEGER", "since": "INTEGER", "checked": "INTEGER", "received": "INTEGER",
    "written": "INTEGER",
}
# The checked day's column stays (the site refuses a table without one it expects) and is never written: a page reads
# that day from the sample's table (getCheckedDays, src/lib/db/uscisSample.ts).
WRITTEN_COLUMNS = tuple(c for c in PACKED_COLUMNS if c != "checked")
# What the view shows beside the words: the packed columns with no name of their own there.
_BARE = tuple(c for c in PACKED_COLUMNS if c not in UNPACKED)


def unpacked(column: str, row: str) -> str:
    """The SQL that reads one of a receipt's columns from a packed row (`row`: an alias, or a trigger's new or old)."""
    return (_CENTER if column == "center" else UNPACKED[column]).replace("{r}", row)


def schema_ddl() -> list[str]:
    """The packed table, its words and the view."""
    columns = ", ".join(f"{c} {kind}" for c, kind in PACKED_COLUMNS.items())
    shown = ", ".join([*(f"{unpacked(c, 'p')} AS {c}" for c in UNPACKED), *(f"p.{c}" for c in _BARE)])
    return [
        f"CREATE TABLE IF NOT EXISTS {PACKED} ({columns}) WITHOUT ROWID",
        f"CREATE TABLE IF NOT EXISTS {WORDS} (list TEXT NOT NULL, id NUMERIC NOT NULL, word TEXT NOT NULL, "
        "PRIMARY KEY (list, id), UNIQUE (list, word)) WITHOUT ROWID",
        f"CREATE VIEW IF NOT EXISTS {RECEIPTS} AS SELECT {shown} FROM {PACKED} AS p",
    ]


# ---------------------------------------------------------------------------
# The words
# ---------------------------------------------------------------------------

def in_order(word: str) -> tuple[str, str]:
    """Where a word sorts: without its capitals (SQLite's NOCASE, which folds ASCII alone), then with them."""
    return "".join(c.lower() if c.isascii() else c for c in word), word


def number_between(lo: float, hi: float) -> int | float:
    """A number between two others: a whole one while there is one, since those are stored in a byte or two."""
    middle = int((lo + hi) // 2)
    return middle if lo < middle < hi else (lo + hi) / 2


def spaced(name: str, words: Iterable[str]) -> dict[str, int]:
    """A list's first words, in order and evenly apart, so a word USCIS adds later finds a place between two."""
    ordered = sorted(set(words), key=in_order)
    gap = 2 * REACH[name] / (len(ordered) + 1)
    return {w: round(gap * (i + 1)) - REACH[name] for i, w in enumerate(ordered)}


class Words:
    """The numbers of every status, form and kind the receipts have had."""

    def __init__(self, stored: Iterable[tuple[str, float, str]] = ()) -> None:
        self.ids: dict[str, dict[str, float]] = {name: {} for name in REACH}
        for name, number, word in stored:
            self.ids[name][word] = float(number)

    @classmethod
    def read(cls, db) -> Words:
        return cls(query_rows(db, f"SELECT list, id, word FROM {WORDS}"))

    def add(self, name: str, word: str) -> dict:
        """Give a new word its number, and return the statement that stores it."""
        at, held = in_order(word), self.ids[name]
        below = max((n for w, n in held.items() if in_order(w) < at), default=-REACH[name] - 1)
        above = min((n for w, n in held.items() if in_order(w) > at), default=REACH[name] + 1)
        held[word] = number_between(below, above)
        return self.store(name, word)

    def seed(self, name: str, words: Iterable[str]) -> list[dict]:
        """An empty list's first words."""
        self.ids[name] = dict(spaced(name, words))
        return [self.store(name, w) for w in self.ids[name]]

    def store(self, name: str, word: str) -> dict:
        return stmt(f"INSERT INTO {WORDS} (list, id, word) VALUES (?, ?, ?)", [name, self.ids[name][word], word])


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

def pack(row: Mapping, words: Words) -> tuple:
    """A receipt's row (lib_case_index.receipt_row) as WRITTEN_COLUMNS."""
    receipt, block = row["case_number"], row["block"]
    if block and not receipt.startswith(block):
        raise ValueError(f"a receipt's block isn't how its number starts: {len(block)} characters")

    def word(name: str) -> float | None:
        return words.ids[name][row[name]] if row[name] else None
    return (receipt_number(receipt), word("status"), STATUS_GROUPS[row["status_group"]], row["is_final"], word("form"),
            word("kind"), len(block) if block else None, *(day_number(row[c]) for c in ("filed_on", "decided_on")),
            row["decided_seen"], *(day_number(row[c]) for c in ("moved_on", "since_on", "received_on")),
            row["updated_at"] // 1000)


def upsert_stmts(rows: Sequence[Mapping], words: Words, per_stmt: int) -> list[dict]:
    """The statements that write receipts, each new word's number first."""
    out = [words.add(name, word) for name in REACH
           for word in sorted({r[name] for r in rows if r[name]} - words.ids[name].keys())]
    columns = list(WRITTEN_COLUMNS)
    mark = "(" + ",".join("?" * len(columns)) + ")"
    sets = ", ".join(f"{c} = excluded.{c}" for c in columns[1:])
    for i in range(0, len(rows), per_stmt):
        packed = [pack(r, words) for r in rows[i:i + per_stmt]]
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        out.append(stmt(f"INSERT INTO {PACKED} ({','.join(columns)}) VALUES {','.join([mark] * len(packed))} "
                        f"ON CONFLICT(number) DO UPDATE SET {sets}", [v for r in packed for v in r]))
    return out


def delete_stmts(receipts: Sequence[str], per_stmt: int) -> list[dict]:
    return [stmt(f"DELETE FROM {PACKED} WHERE number IN ({','.join('?' * len(chunk))})", [receipt_number(r) for r in chunk])
            for chunk in (receipts[i:i + per_stmt] for i in range(0, len(receipts), per_stmt))]

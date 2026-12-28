"""Take the parts of the case index's file that a newer layout replaced out of it, and give their space back to the disk.

WHY. SQLite keeps a dropped table's pages for later use and never hands them to the disk by itself, and VACUUM needs
room for a second copy of the file. Dec 27 2026: 31.5 GB, of which the receipts in words, two older count tables and
seven of the LCAs' indexes, all since written smaller beside them, held about 14.

HOW. Each replaced part is dropped on its own, once what replaced it is whole. Then the free pages' blocks are given
back where they lie (a hole in the file): the file reads the same and keeps its length, and takes less of the disk
(`du`, never `ls`, shows it). SQLite never reads a free page's content, and writes one before it uses it again. A
search that began before a drop still reads the old pages, so a hole is cut only while this holds the write lock and
the write-ahead log has just been folded in whole, which waits for every such search to end.

Run by hand, at a quiet hour, once the release that reads the new layout has been live a day (an older one can't
search the file after this): `python3 scripts/shrink_search_file.py /srv/permtracker/db-search/search.db`, which says
what it would drop, then with `--apply`. Dropping a table reads all its pages, so the nightly writers wait or try
again. Safe to stop and run again.
"""
from __future__ import annotations

import argparse
import ctypes
import fcntl
import os
import sqlite3
import struct
import sys
import time
from array import array
from collections.abc import Iterator

from build_case_index import LCA_TABLE, MAIN_TABLE, RECEIPT_TABLE, receipt_index_ddl
from lib_local_db import GIB, open_search_file

OLD_RECEIPTS = "uscis_search"
# Each part a newer one replaced, in the order they go: a table's triggers before what they write.
REPLACED: tuple[tuple[str, str], ...] = (
    *((kind, f"{table}_{name}") for table in (MAIN_TABLE, LCA_TABLE)
      for kind, name in (("TRIGGER", "grp_ai"), ("TRIGGER", "grp_ad"), ("TRIGGER", "grp_au"), ("TABLE", "groups"))),
    *(("INDEX", f"{LCA_TABLE}_{name}") for name in (
        "prog_grp_filed", "prog_grp_decided", "prog_wage", "state_prog_grp", "prog_state_grp", "prog_soc_grp", "prog_visa_grp")),
    *(("TRIGGER", f"{OLD_RECEIPTS}_{name}") for name in ("cnt_ai", "cnt_ad", "cnt_au", "day_ai", "day_ad", "day_au")),
    *(("INDEX", f"{OLD_RECEIPTS}_{name}") for name in ("grp", "form", "status", "filed", "decided", "moved", "received")),
    ("TABLE", f"{OLD_RECEIPTS}_counts"),
    ("TABLE", f"{OLD_RECEIPTS}_daily"),
    ("TABLE", OLD_RECEIPTS),
)

# How long one hold of the write lock cuts holes, and the pause after it: a catch-up waits up to 30 s for the lock.
HOLD_S = 5.0
PAUSE_S = 1.0
# How many times the log is folded before a search that won't end is left for another run (each try waits 30 s).
FOLD_TRIES = 10
# The file header's page size, first free-list page and count of free pages (sqlite.org/fileformat2.html, 1.3).
PAGE_SIZE_AT, FREE_AT = 16, 32


def names(conn: sqlite3.Connection) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master")}


def missing(conn: sqlite3.Connection) -> list[str]:
    """What the new layout still lacks, in words; nothing is dropped while there's any."""
    have = names(conn)
    wanted = [*(sql.split("IF NOT EXISTS ")[1].split()[0] for sql in receipt_index_ddl()),
              *(f"{t}_slim" for t in (MAIN_TABLE, LCA_TABLE)), f"{RECEIPT_TABLE}_counts", f"{RECEIPT_TABLE}_daily"]
    out = [f"{name} isn't built" for name in wanted if name not in have]
    if not out and f"{OLD_RECEIPTS}_counts" in have:
        old, new = (conn.execute(f"SELECT COALESCE(SUM(n), 0) FROM {t}_counts").fetchone()[0] for t in (OLD_RECEIPTS, RECEIPT_TABLE))
        if new < old:
            out.append(f"{RECEIPT_TABLE} holds {new:,} receipts, {OLD_RECEIPTS} {old:,}")
    return out


def fold(conn: sqlite3.Connection) -> bool:
    """The write-ahead log folded into the file and emptied: every search from here reads the file as it now is. False
    while a longer one still reads an older state."""
    busy, _, _ = conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
    return not busy


def cut_hole(fd: int, start: int, length: int) -> None:
    """Give a stretch of the file back to the disk; it reads as zeros and the file keeps its length."""
    if sys.platform == "darwin":
        fcntl.fcntl(fd, 99, struct.pack("IIqq", 0, 0, start, length))  # F_PUNCHHOLE, so the test runs on a Mac
        return
    keep_size_punch_hole = 0x01 | 0x02
    if _libc.fallocate(fd, keep_size_punch_hole, ctypes.c_longlong(start), ctypes.c_longlong(length)):
        raise OSError(ctypes.get_errno(), "the disk wouldn't take a stretch of the file back")


_libc = ctypes.CDLL(None, use_errno=True)


def free_pages(fd: int, page: int) -> Iterator[list[int]]:
    """The free list as the file holds it, one list page's entries at a time, in order. The list pages themselves are
    read by SQLite, so they're never given back."""
    trunk, count = struct.unpack(">II", os.pread(fd, 8, FREE_AT))
    seen = 0
    while trunk:
        held = os.pread(fd, page, (trunk - 1) * page)
        trunk, n = struct.unpack_from(">II", held)
        leaves = array("I", held[8:8 + 4 * n])
        leaves.byteswap()
        seen += 1 + n
        yield sorted(leaves)
    if seen != count:
        raise RuntimeError(f"the free list holds {seen:,} pages, its count says {count:,}")


def runs(pages: list[int]) -> Iterator[tuple[int, int]]:
    """Consecutive pages as (first, how many)."""
    first = last = None
    for p in pages:
        if last is not None and p == last + 1:
            last = p
            continue
        if first is not None:
            yield first, last - first + 1
        first = last = p
    if first is not None:
        yield first, last - first + 1


def give_back(conn: sqlite3.Connection, fd: int, path: str, log=print) -> bool:
    """Give every free page's block back, a few seconds of the write lock at a time. False when a search that won't end
    kept the log from being folded."""
    page = struct.unpack(">H", os.pread(fd, 2, PAGE_SIZE_AT))[0]
    page = 65_536 if page == 1 else page
    given = bytearray()
    tries = 0
    while tries < FOLD_TRIES:
        folded = fold(conn)
        conn.execute("BEGIN IMMEDIATE")
        try:
            if not folded or os.path.getsize(f"{path}-wal"):
                tries += 1
                continue
            given.extend(bytes(os.fstat(fd).st_size // page + 1 - len(given)))
            until, whole = time.monotonic() + HOLD_S, True
            for leaves in free_pages(fd, page):
                if time.monotonic() > until:
                    whole = False
                    break
                for first, n in runs([p for p in leaves if not given[p]]):
                    cut_hole(fd, (first - 1) * page, n * page)
                    given[first:first + n] = b"\x01" * n
        finally:
            conn.execute("ROLLBACK")
        log(f"  {sum(given) * page / GIB:6.2f} GB of free pages given back")
        if whole:
            return True
        time.sleep(PAUSE_S)
    return False


def on_disk(fd: int) -> float:
    return os.fstat(fd).st_blocks * 512 / GIB


def main(argv: list[str] | None = None, log=print) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("file", help="the case index's file")
    ap.add_argument("--apply", action="store_true", help="drop and give back; without it, only say what would go")
    args = ap.parse_args(argv)
    # Opened before the database and closed after it: closing any descriptor of a file ends the process's locks on it.
    fd = os.open(args.file, os.O_RDWR)
    conn = open_search_file(args.file)
    try:
        # What's dropped is given back whole, so its pages needn't be zeroed through the log first.
        conn.execute("PRAGMA secure_delete=OFF")
        if short := missing(conn):
            log("nothing dropped: " + "; ".join(short))
            return 1
        have = names(conn)
        going = [(kind, name) for kind, name in REPLACED if name in have]
        log(f"{on_disk(fd):.2f} GB on the disk; to drop: {', '.join(n for _, n in going) or 'nothing'}")
        if not args.apply:
            return 0
        for kind, name in going:
            t = time.time()
            conn.execute(f"DROP {kind} {name}")
            log(f"  {time.time() - t:7.2f} s  {name} dropped")
        whole = give_back(conn, fd, args.file, log)
        log(f"{on_disk(fd):.2f} GB on the disk now" + ("" if whole else "; a search still reads an older state, so run this again"))
        return 0 if whole else 1
    finally:
        conn.close()
        os.close(fd)


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Load the USCIS case-status sample into the database (Batch 3, Nov 25 2026).

    python3 scripts/ingest_uscis_sample.py load <dir>            # sample-cases.csv and sample-figures.json
    python3 scripts/ingest_uscis_sample.py load <dir> --dry-run  # check and count, write nothing
    python3 scripts/ingest_uscis_sample.py load <dir> --figures-only  # the figures now, the cases table at night
    python3 scripts/ingest_uscis_sample.py typed <dir>           # typed-cases.csv, the typed numbers in minutes
    python3 scripts/ingest_uscis_sample.py blocks <dir>          # block-figures.json, an asked block's figures in minutes
    python3 scripts/ingest_uscis_sample.py blocks <dir> --after-load  # put back those a full load read before their walk
    python3 scripts/ingest_uscis_sample.py history <dir>         # sample-history.csv and the step times (plan N27 E)
    python3 scripts/ingest_uscis_sample.py history <dir> --dry-run  # what comes next after each status, counted per form
    python3 scripts/ingest_uscis_sample.py base <dir>            # the next load's base, read from the cases table itself
    python3 scripts/ingest_uscis_sample.py pack <dir>            # the inbox's two big files compressed where they lie

The sample is a spread of USCIS receipt numbers checked on USCIS's public Case Status page. Its files are prepared off
this server and copied into <dir>:
- sample-cases.csv: each number with a case, at its newest status, the Eastern day it was checked and the day that
  status was first seen;
- sample-figures.json: the estimated shares by receipt month and by block, each with its margin, and the day it's for.

Each load writes only what changed since the last one (the last loaded file is kept compressed in loaded/): a changed row
is upserted into uscis_sample_cases, a number gone from the file deleted, and a status that changed recorded in
uscis_sample_events (a first sighting isn't a move), with the days the old status was first and last seen. Each block's
I-485s filed with an I-485J go to 'uscis_sample_eb_split' (scripts/lib_eb_split.py). The figures go to perm_docs 'uscis_sample_months' and
'uscis_sample_blocks', the sample's frozen month estimates to 'uscis_sample_month_estimates' (scored against USCIS's
monthly report), and 'uscis_sample' holds the day, the count and when it loaded; 'uscis_sample_load' records the
last load of the cases table, which --figures-only (a few small documents, safe in the day) leaves alone. A repeat of
the last day is skipped; an older day, a file under 95% of the last load's cases, figures that disagree with the cases file, and
figures holding any receipt number are refused, leaving the last good load in place. A receipt number reaches a reader
only through that number's own lookup.
"""
from __future__ import annotations

import argparse
import contextlib
import csv
import datetime as dt
import gzip
import hashlib
import io
import itertools
import json
import os
import re
import sys
import time
from itertools import islice

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_db import VALUE_LIMIT  # noqa: E402
import lib_receipt_changes  # noqa: E402

SCRIPT = "ingest_uscis_sample.py"
DATASET = "uscis-sample"
CASE_FIELDS = ("receipt", "form", "grp", "status", "checked_on", "since_on", "month", "kind")
GROUPS = frozenset({"approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting", "rejected", "decided", "other"})
RECEIPT = re.compile(r"^[A-Z]{3}[0-9]{10}$")
ANY_RECEIPT = re.compile(r"[A-Z]{3}[0-9]{10}")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SHRINK_FLOOR = 0.95
LOADED = "loaded"
DDL = [
    """CREATE TABLE IF NOT EXISTS uscis_sample_cases (
        receipt TEXT PRIMARY KEY, prefix TEXT NOT NULL, block TEXT, form TEXT, grp TEXT NOT NULL, status TEXT NOT NULL,
        checked_on TEXT NOT NULL, since_on TEXT NOT NULL, month TEXT, kind TEXT)""",
    "CREATE INDEX IF NOT EXISTS uscis_sample_cases_block ON uscis_sample_cases (block, grp)",
    """CREATE TABLE IF NOT EXISTS uscis_sample_events (
        receipt TEXT NOT NULL, on_day TEXT NOT NULL, from_grp TEXT, to_grp TEXT NOT NULL, from_status TEXT,
        to_status TEXT NOT NULL, form TEXT, from_first TEXT, from_last TEXT, PRIMARY KEY (receipt, on_day, to_status))""",
    "CREATE INDEX IF NOT EXISTS uscis_sample_events_day ON uscis_sample_events (on_day, to_grp)",
]
# A move keeps the days the sample first and last saw the status before it (Nov 29 2026), so a receipt's road can say
# the change came between those two looks. Added to the live table by add_missing_columns before the first write.
EVENT_COLUMNS = {"from_first": "TEXT", "from_last": "TEXT", "decided_on": "TEXT"}
# A decision's day is the one USCIS's own notice gives ("On December 4, 2026, we approved ..."), which the history keeps
# as usc_on; a move whose notice gives no date (an oath ceremony's, above all) takes the last day USCIS was open up to
# the sighting (office_day; Dec 7 2026: /uscis-decisions counted 5,284
# approvals on Saturday Dec 5, the day the sample saw them, of which USCIS dated 270 that day and 4,064 on Dec 3 and 4).
# Until its notice has been read (date_new_moves, right after each load) a move has no day and no daily count takes it:
# written with the day it was seen, a night whose dating step didn't run showed 10,027 approvals on Dec 24 2026, a day
# USCIS was closed.
# A notice's date counts when it falls on or before the sighting and no more than DECIDED_WINDOW_DAYS before it; the
# last REFINE_DAYS days are read again after every load, as later checks bring the history's dates in.
DECIDED_INDEX = "CREATE INDEX IF NOT EXISTS uscis_sample_events_decided ON uscis_sample_events (decided_on, to_grp)"
DECIDED_WINDOW_DAYS = 45
REFINE_DAYS = 30
REDATE_BUDGET_S = 20 * 60
# How many days before the last whole run a load's changes are read again from the history file (sync_moves): a file can
# miss a day, and a run that was late or missed reads back to where the last one ended, at most REFINE_DAYS.
MOVES_BACK_DAYS = 2
# A block's day is whole when it missed no more than this share of its approvals, or this few (BlockApprovals).
MISSED_SHARE = 0.05
MISSED_FEW = 2
WHOLE_FROM_KEY = "uscis_block_whole_from"
# This many moves (or 1 in 100) may be missing from the history file before the dating step counts as failed.
UNDATED_FLOOR = 200
RECEIPT_LEN = 13


class SampleError(ValueError):
    """A file the loader refuses; the last good load stays."""


# The last whole load's copy of each file, which the next load diffs against, is kept compressed in the loaded folder
# (Dec 14 2026: the plain copies of the cases and history files held 5.2 GB of the server's disk beside the inbox's own
# two, and the disk alarm kept firing). Level 6, measured on 256 MiB of the real cases file on the server that day:
# 5.8% of the size at 77 MB/s, where level 9 kept 5.1% at 30 MB/s and level 1 8.5% at 208 MB/s.
KEPT_LEVEL = 6
GZIP_MAGIC = b"\x1f\x8b"


class _FromStart(io.RawIOBase):
    """One reader's own place in a file somebody else holds open."""

    def __init__(self, fd: int):
        self._fd, self._at = fd, 0

    def readable(self) -> bool:
        return True

    def readinto(self, buffer) -> int:
        data = os.pread(self._fd, len(buffer), self._at)
        buffer[:len(data)] = data
        self._at += len(data)
        return len(data)


class HeldFile:
    """A file held open from the start of a run to its end, so every pass over it reads the same one. A newer export
    lands under the same name while a load runs; opened by name on each pass, the load of Dec 24 2026 read one file and
    then kept the newer one as the file it had loaded, so the next load found nothing to write and what changed between
    the two never reached the table."""

    def __init__(self, path: str):
        self.path = path
        self._fd = os.open(path, os.O_RDONLY)

    def open(self) -> io.BufferedReader:
        return io.BufferedReader(_FromStart(self._fd), 1 << 20)

    def __enter__(self) -> "HeldFile":
        return self

    def __exit__(self, *_exc) -> None:
        os.close(self._fd)


def open_bytes(src: str | HeldFile):
    return src.open() if isinstance(src, HeldFile) else open(src, "rb")


def is_packed(src: str | HeldFile) -> bool:
    """Whether a file is gzip-compressed, told by its first two bytes, so a copy set aside under another name (.prev)
    reads the same as the kept one."""
    with open_bytes(src) as f:
        return f.read(2) == GZIP_MAGIC


def open_csv(src: str | HeldFile):
    """A sample file opened to read as text, through gzip when it's compressed."""
    if is_packed(src):
        return gzip.open(src.open() if isinstance(src, HeldFile) else src, "rt", newline="", encoding="utf-8")
    return io.TextIOWrapper(open_bytes(src), newline="", encoding="utf-8")


def open_plain(src: str | HeldFile):
    """The bytes of a sample file as it was sent, whether it's compressed on disk or not."""
    if is_packed(src):
        return gzip.open(src.open() if isinstance(src, HeldFile) else src, "rb")
    return open_bytes(src)


def kept_copy(folder: str, name: str) -> str | None:
    """The last whole load's copy of `name`: the compressed one, else a plain one an earlier loader kept, else None."""
    base = os.path.join(folder, LOADED, name)
    for path in (base + ".gz", base):
        if os.path.exists(path):
            return path
    return None


def _read_full(f, size: int) -> bytes:
    parts, got = [], 0
    while got < size:
        part = f.read(size - got)
        if not part:
            break
        parts.append(part)
        got += len(part)
    return b"".join(parts)


def pack_to(src: str | HeldFile, out_path: str) -> str:
    """`src` compressed to `out_path` and read back against it; a copy that differs goes, and OSError says so."""
    want, got = hashlib.sha256(), hashlib.sha256()
    with open_plain(src) as f, gzip.open(out_path, "wb", compresslevel=KEPT_LEVEL) as out:
        for block in iter(lambda: f.read(1 << 20), b""):
            want.update(block)
            out.write(block)
    try:
        with gzip.open(out_path, "rb") as f:
            for block in iter(lambda: f.read(1 << 20), b""):
                got.update(block)
        same = got.digest() == want.digest()
    except (OSError, EOFError):
        same = False
    if not same:
        os.remove(out_path)
        raise OSError(f"the compressed copy {os.path.basename(out_path)} doesn't read back as the file it came from")
    return out_path


def pack_sent(folder: str) -> list[str]:
    """Each big file in the inbox compressed where it lies, once the night's loads have read it: every reader opens
    either form, and the next export replaces it whole. The names packed. A file that changes while it's compressed is
    left as it is. What the evening's count saved for the history file stays its own (saved_figures reads by size and
    time, and the packed file has others)."""
    packed = []
    for name in ("sample-cases.csv", "sample-history.csv"):
        path = os.path.join(folder, name)
        if not os.path.isfile(path) or is_packed(path):
            continue
        before = os.stat(path)
        tmp = pack_to(path, path + ".pack")
        now = os.stat(path)
        if (now.st_ino, now.st_size, now.st_mtime_ns) != (before.st_ino, before.st_size, before.st_mtime_ns):
            os.remove(tmp)
            continue
        os.chmod(tmp, 0o640)
        os.utime(tmp, ns=(before.st_atime_ns, before.st_mtime_ns))
        old = file_signature(path)
        os.replace(tmp, path)
        packed.append(name)
        if name == "sample-history.csv":
            figures_path = os.path.join(folder, LOADED, HISTORY_FIGURES)
            got = saved_figures(figures_path, old)
            if got is not None:
                save_figures(figures_path, file_signature(path), got)
    return packed


def keep_loaded(src: str | HeldFile, folder: str, name: str) -> str:
    """Keep the file a whole load just loaded as the next load's copy, compressed (loaded/<name>.gz) and read back
    against the source before it replaces the last one; a plain copy an earlier loader kept goes. The source itself, the
    inbox's file, is left as it is. The kept path."""
    os.makedirs(os.path.join(folder, LOADED), exist_ok=True)
    kept = os.path.join(folder, LOADED, name + ".gz")
    os.replace(pack_to(src, kept + ".tmp"), kept)
    plain = os.path.join(folder, LOADED, name)
    if os.path.exists(plain):
        os.remove(plain)
    return kept


def same_as_kept(path: str, kept: str, block: int = 1 << 20) -> bool:
    """Whether a file is byte for byte the kept copy (compressed or plain), read side by side to the first difference."""
    with open_plain(path) as a, open_plain(kept) as b:
        while True:
            x, y = _read_full(a, block), _read_full(b, block)
            if x != y:
                return False
            if not x:
                return True


# The service centers' letters; a paper number from any other letters has no block (convex/lib/receiptBlocks.ts).
PAPER_PREFIXES = frozenset({"EAC", "WAC", "LIN", "SRC", "NBC", "MSC", "YSC"})


def block_of(receipt: str) -> str | None:
    """The block a receipt falls in, by the site's one rule (convex/lib/receiptBlocks.ts; both held to
    scripts/data/receipt_block_cases.json): an online (IOE) number's first eight characters, 100,000 numbers
    ("IOE09366"); a paper lockbox number's first nine (the center, the fiscal year, 9, then three digits), 10,000
    numbers; a paper day-series number's first eight, one day's numbers. Anything else has none."""
    if not RECEIPT.match(receipt):
        return None
    if receipt.startswith("IOE"):
        return receipt[:8]
    if receipt[:3] not in PAPER_PREFIXES:
        return None
    if receipt[5] == "9":
        return receipt[:9]
    return receipt[:8] if 1 <= int(receipt[5:8]) <= 366 else None


def is_block(name: str) -> bool:
    """Whether a name is a block by the same rule ("IOE09366", "EAC359021", "SRC35304")."""
    pad = {8: "00000", 9: "0000"}.get(len(name))
    return bool(pad) and block_of(name + pad) == name


def block_size(name: str) -> int:
    """How many receipt numbers a block spans: 10,000 for a paper lockbox block, 100,000 for the rest."""
    return 10_000 if len(name) == 9 else 100_000


# A block's commonest waiting steps keep their words, form by form; the rest are counted together (status ""), so the
# document stays small (the card names four).
MIX_STEPS = 12


REACHED_FORMS = ("I-485", "I-765", "I-130", "I-129", "I-131")
REACHED_MONTHS = 24
OPEN_GROUPS = ("waiting", "rfe")


def counted(cases, *counters) -> list:
    """What each counter makes of the cases, all from one read of them (Dec 26 2026: 33 million rows read once a figure
    left a load 5 minutes inside its limit)."""
    adds = [c.add for c in counters]
    for r, row in cases.items():
        for add in adds:
            add(r, row)
    return [c.out() for c in counters]


def reached_by_month(cases, as_of: str) -> dict[str, list[dict]]:
    return counted(cases, ReachedByMonth(as_of))[0]


class ReachedByMonth:
    """How far USCIS has got with each of a few forms, by the month its online (IOE) cases were received: per month,
    the cases the sample holds and the share decided (anything but waiting or an evidence request), with its 95%
    Wilson range. Shares, so a month the walk checked in full weighs no more than one it sampled. The month the sample
    is dated in is still filling and is left out; only the newest REACHED_MONTHS months are kept. The block list's
    "Which receipt month USCIS has reached" reads it (src/lib/uscisSample.ts decidedThrough)."""

    def __init__(self, as_of: str):
        self.filling = as_of[:7]
        self.tally: dict[tuple[str, str], list[int]] = {}  # cases, decided, approved

    def add(self, r: str, row) -> None:
        form = row["form"]
        if form not in REACHED_FORMS:
            return
        month = row["month"] or ""
        if not month or month >= self.filling or not r.startswith("IOE"):
            return
        t = self.tally.setdefault((form, month), [0, 0, 0])
        t[0] += 1
        if row["grp"] not in OPEN_GROUPS:
            t[1] += 1
        if row["grp"] == "approved":
            t[2] += 1

    def out(self) -> dict[str, list[dict]]:
        from lib_wilson import wilson_interval

        out: dict[str, list[dict]] = {}
        for form in REACHED_FORMS:
            months = sorted(m for f, m in self.tally if f == form)[-REACHED_MONTHS:]
            rows = []
            for m in months:
                n, k, a = self.tally[(form, m)]
                lo, hi = wilson_interval(k, n) or (0.0, 100.0)
                alo, ahi = wilson_interval(a, n) or (0.0, 100.0)
                rows.append({"month": m, "counted": n, "decided": round(k / n, 4), "low": round(lo / 100, 4), "high": round(hi / 100, 4),
                             "approved": round(a / n, 4), "approved_low": round(alo / 100, 4), "approved_high": round(ahi / 100, 4),
                             "closed": round((k - a) / n, 4), "waiting": round((n - k) / n, 4)})
            if rows:
                out[form] = rows
        return out


def block_mix(cases) -> dict[str, dict[str, list[list]]]:
    return counted(cases, BlockMix())[0]


class BlockMix:
    """Each online block's cases counted for its page's card, form by form (Nov 26 2026: people pass around one form's
    picture, a block's work permits): {block: {form: [[group, status, count], ...]}}, an outcome counted by its group
    alone (status ""), a waiting case by USCIS's own words, so the card can name the steps. Counted here once a night,
    so a page reads one document instead of grouping some 100,000 rows a block. No receipt number goes in a row."""

    def __init__(self) -> None:
        self.counts: dict[str, dict[str, dict[tuple[str, str], int]]] = {}

    def add(self, r: str, row) -> None:
        block = block_of(r)
        if block is None:
            return
        grp = row["grp"]
        key = (grp, row["status"] if grp == "waiting" else "")
        f = self.counts.setdefault(block, {}).setdefault(row["form"] or "", {})
        f[key] = f.get(key, 0) + 1

    def out(self) -> dict[str, dict[str, list[list]]]:
        out: dict[str, dict[str, list[list]]] = {}
        for block, forms in sorted(self.counts.items()):
            out[block] = {}
            for form, b in sorted(forms.items()):
                rows = sorted(b.items(), key=lambda kv: (-kv[1], kv[0]))
                named = [kv for kv in rows if kv[0][0] == "waiting" and kv[0][1]]
                rest = sum(n for _, n in named[MIX_STEPS:])
                keep = [kv for kv in rows if not (kv[0][0] == "waiting" and kv[0][1])] + named[:MIX_STEPS]
                keep.sort(key=lambda kv: (-kv[1], kv[0]))
                out[block][form] = [[g, st, n] for (g, st), n in keep] + ([["waiting", "", rest]] if rest else [])
        return out


_AT = {f: i for i, f in enumerate(CASE_FIELDS)}


class Case(tuple):
    """One case's row: a tuple in CASE_FIELDS order, read by field name (row["status"]) as the dict it replaced was.
    A night's file holds about 1.75 million cases (Nov 26 2026); as dicts, with every statement built in one list, the
    load reached 2.97 GB under its unit's 3 GB ceiling and crawled until its 30 minutes ran out."""

    __slots__ = ()

    def __getitem__(self, key):
        return tuple.__getitem__(self, _AT[key] if isinstance(key, str) else key)

    def get(self, key, default=None):
        return self[key] if key in _AT else default


def read_cases(path: str) -> dict[str, Case]:
    """Every case in the file, keyed by receipt, each field but the receipt one shared string (sys.intern): a
    status, a form or a day repeats across hundreds of thousands of rows."""
    with open_csv(path) as f:
        reader = csv.reader(f)
        head = tuple(next(reader, ()))
        if head != CASE_FIELDS:
            raise SampleError(f"sample-cases.csv has the columns {list(head)}, not {list(CASE_FIELDS)}")
        out: dict[str, Case] = {}
        intern = sys.intern
        for i, cells in enumerate(reader, start=2):
            if len(cells) != len(CASE_FIELDS):
                raise SampleError(f"line {i}: {len(cells)} columns, not {len(CASE_FIELDS)}")
            receipt, form, grp, status, checked_on, since_on, month, kind = cells
            if not RECEIPT.match(receipt or ""):
                raise SampleError(f"line {i}: a malformed receipt")
            if grp not in GROUPS:
                raise SampleError(f"line {i}: the group '{grp}' isn't one the site knows")
            if not (DAY.match(checked_on or "") and DAY.match(since_on or "")):
                raise SampleError(f"line {i}: a day that isn't YYYY-MM-DD")
            out[receipt] = Case((receipt, intern(form), intern(grp), intern(status), intern(checked_on),
                                 intern(since_on), intern(month), intern(kind)))
        return out


def iter_cases(path: str | HeldFile, checked: bool = False):
    """Each case in the file as (receipt, Case), checked as read_cases checks it, and in receipt order: the checker writes
    the file sorted, which lets two nights' files be compared as streams (merge_diff). `checked`: this run has already
    read the whole file and checked every row, so they're only read."""
    with open_csv(path) as f:
        reader = csv.reader(f)
        head = tuple(next(reader, ()))
        if head != CASE_FIELDS:
            raise SampleError(f"sample-cases.csv has the columns {list(head)}, not {list(CASE_FIELDS)}")
        if checked:
            for cells in reader:
                yield cells[0], Case(cells)
            return
        before = ""
        for i, cells in enumerate(reader, start=2):
            if len(cells) != len(CASE_FIELDS):
                raise SampleError(f"line {i}: {len(cells)} columns, not {len(CASE_FIELDS)}")
            receipt, form, grp, status, checked_on, since_on, month, kind = cells
            if not RECEIPT.match(receipt or ""):
                raise SampleError(f"line {i}: a malformed receipt")
            if grp not in GROUPS:
                raise SampleError(f"line {i}: the group '{grp}' isn't one the site knows")
            if not (DAY.match(checked_on or "") and DAY.match(since_on or "")):
                raise SampleError(f"line {i}: a day that isn't YYYY-MM-DD")
            if receipt <= before:
                raise SampleError(f"line {i}: out of receipt order")
            before = receipt
            yield receipt, Case((receipt, form, grp, status, checked_on, since_on, month, kind))


class CaseFile:
    """A night's cases read as a stream, again on each pass, so the 9.6 million of Nov 29 2026 never sit in memory: held
    twice (the last load's and the new one) they reached 3.2 GB and 1.6 GB of swap, and the load ran out of its 30
    minutes. items() and len() are all the figures and the diff need; the first len() checks the whole file."""

    def __init__(self, path: str | HeldFile):
        self.path = path
        self._n: int | None = None

    def items(self):
        return iter_cases(self.path, checked=self._n is not None)

    def __len__(self) -> int:
        if self._n is None:
            self._n = sum(1 for _ in iter_cases(self.path))
        return self._n

    def count(self, *counters) -> list:
        """len()'s check of the whole file and every counter's figures, in the same read."""
        n = 0

        def rows():
            nonlocal n
            for item in iter_cases(self.path):
                n += 1
                yield item

        made = counted(_Rows(rows()), *counters)
        self._n = n
        return made


class _Rows:
    """A stream of cases, read once, where a CaseFile or a dict is expected."""

    def __init__(self, rows):
        self._rows = rows

    def items(self):
        return self._rows


def merge_diff(prev_items, new_items, part: str = "all"):
    """diff_cases over two streams in receipt order: ("put", row) for a new or changed case, ("delete", receipt) for one
    gone, ("move", event) for a changed status, in receipt order. `part` "moves" gives only the cases gone and those
    whose status changed, "new" only the cases seen for the first time, "rest" only those whose status held; "all"
    gives every one."""
    prev_items, new_items = iter(prev_items), iter(new_items)
    p, n = next(prev_items, None), next(new_items, None)
    moves, fresh, rest = (part in ("all", kind) for kind in ("moves", "new", "rest"))
    while p is not None or n is not None:
        if n is None or (p is not None and p[0] < n[0]):
            if moves:
                yield "delete", p[0]
            p = next(prev_items, None)
        elif p is None or n[0] < p[0]:
            if fresh:
                yield "put", n[1]
            n = next(new_items, None)
        else:
            old, row = p[1], n[1]
            if old != row and (moves if old["status"] != row["status"] else rest):
                yield "put", row
                if old["status"] != row["status"]:
                    yield "move", {"receipt": n[0], "on_day": row["since_on"], "from_grp": old["grp"], "to_grp": row["grp"],
                                   "from_status": old["status"], "to_status": row["status"], "form": row["form"],
                                   "from_first": old["since_on"], "from_last": old["checked_on"]}
            p, n = next(prev_items, None), next(new_items, None)


def merge_statements(changes, counts: dict, drawn: list | None = None, written: set | None = None):
    """The writes for merge_diff's changes, counted by kind as they're drawn; with `drawn`, its first item is kept as
    the receipt of the last statement drawn; with `written`, every receipt drawn is added to it."""
    for kind, v in changes:
        counts[kind] = counts.get(kind, 0) + 1
        if drawn is not None:
            drawn[0] = v if kind == "delete" else v["receipt"]
        if written is not None:
            written.add(v if kind == "delete" else v["receipt"])
        yield from case_statements([v] if kind == "put" else [], [v] if kind == "delete" else [], [v] if kind == "move" else [])


# The cases load's own budget, well inside the runner's 70 minutes (Dec 3 2026: the runner's timeout killed each load,
# which then recorded nothing, and the next night diffed against the same old file with a day more to write). It stops
# between requests, and the file the next load diffs against becomes what the table holds (rebase_cases). After the
# budget it still writes the figures and rewrites that 2 GB file: with 44 minutes under a 50-minute kill there wasn't
# room, and the 3:40 AM load was killed on Dec 5, 6 and 7 2026 (scripts/oracle/test_sample_load_window.py holds the gap).
CASES_BUDGET_S = 40 * 60
CASES_PAUSE_S = 0.02


def case_lines(src: str | HeldFile):
    """A cases file as lines of bytes under its checked header, each starting with its 13-letter receipt number and
    ending in a newline: a row whose fields nobody needs is copied whole, six times as fast as taken apart and written."""
    with open_plain(src) as f:
        head = next(f, b"").strip().split(b",")
        if head != [c.encode() for c in CASE_FIELDS]:
            raise SampleError(f"sample-cases.csv has the columns {head}, not {list(CASE_FIELDS)}")
        for line in f:
            yield line if line.endswith(b"\n") else line + b"\n"


def rebase_cases(base_path: str | None, new_path: str | HeldFile, upto: str, moved: set | None = None,
                 out_path: str | None = None) -> int:
    """The next load's file after a stop at `upto`: the new file's cases before it, the old file's from it on (it may be
    written in part; an upsert and an event written twice change nothing), except the cases the first passes wrote
    (`moved`: a changed status, gone or new), which are the new file's wherever they fall (a gone one is left out). Both
    files are in receipt order, and both were checked whole before the load wrote anything, so their lines are copied as
    they are. Written to `out_path` (compressed when it ends .gz; the base file itself when none), and a base file of
    another name then goes. The number of cases it holds."""
    stop, ours = upto.encode(), {r.encode() for r in moved or ()}
    out_path = out_path or base_path
    if out_path is None:
        raise ValueError("rebase_cases needs a file to write")
    tmp = out_path + ".tmp"
    n = 0
    with (gzip.open(tmp, "wb", compresslevel=KEPT_LEVEL) if out_path.endswith(".gz") else open(tmp, "wb")) as f:
        f.write(",".join(CASE_FIELDS).encode() + b"\n")
        rows, later = case_lines(new_path), None
        for line in rows:
            if line[:13] >= stop:
                later = line
                break
            f.write(line)
            n += 1
        # From the stop on: the old file's lines, with the new file's for the cases already written, in receipt order.
        written = (x for x in itertools.chain([later] if later else [], rows) if x[:13] in ours) if ours else iter(())
        due = next(written, None)
        base = case_lines(base_path) if base_path and os.path.exists(base_path) else iter(())
        for line in base:
            receipt = line[:13]
            if receipt < stop or receipt in ours:
                continue
            while due is not None and due[:13] < receipt:
                f.write(due)
                n += 1
                due = next(written, None)
            f.write(line)
            n += 1
        while due is not None:
            f.write(due)
            n += 1
            due = next(written, None)
    os.replace(tmp, out_path)
    if base_path and base_path != out_path and os.path.exists(base_path):
        os.remove(base_path)
    return n


def case_statements(upserts, deletes, events):
    """The load's writes, made one at a time as run_stmts sends them, so the night's statements never sit in memory."""
    from lib_db import stmt
    # An upsert, never INSERT OR REPLACE: a case seen again is updated where it sits. About three million cases change
    # each day, nearly all in their checked day alone (Dec 2 2026), and a REPLACE deletes and rewrites the row and every
    # index entry for each. The receipt fixes the prefix and block, so they're never set again.
    put = ("INSERT INTO uscis_sample_cases (receipt, prefix, block, form, grp, status, checked_on, since_on, month, kind) "
           "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(receipt) DO UPDATE SET form = excluded.form, "
           "grp = excluded.grp, status = excluded.status, checked_on = excluded.checked_on, since_on = excluded.since_on, "
           "month = excluded.month, kind = excluded.kind")
    for r in upserts:
        yield stmt(put, [r["receipt"], r["receipt"][:3], block_of(r["receipt"]), r["form"] or None, r["grp"],
                         r["status"], r["checked_on"], r["since_on"], r["month"] or None, r["kind"] or None])
    for r in deletes:
        yield stmt("DELETE FROM uscis_sample_cases WHERE receipt = ?", [r])
    for e in events:
        yield stmt("INSERT OR IGNORE INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, from_status, "
                   "to_status, form, from_first, from_last, decided_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                   [e["receipt"], e["on_day"], e["from_grp"], e["to_grp"], e["from_status"], e["to_status"],
                    e["form"] or None, e.get("from_first"), e.get("from_last"), None])


def ensure_events(db) -> None:
    """The moves table with every column and the decided-day index (a column added to the live table first)."""
    from lib_db import add_missing_columns

    db.script(DDL)
    add_missing_columns(db, "uscis_sample_events", EVENT_COLUMNS)
    db.script([DECIDED_INDEX])
    lib_receipt_changes.ensure(db)


def decided_day(first_seen: str, usc_on: str | None) -> str | None:
    """The day USCIS's notice gives for a status first seen on `first_seen`, when it can be the decision's day: on or
    before the sighting, and no more than DECIDED_WINDOW_DAYS before it. None otherwise (the sighting day stands)."""
    if not usc_on or not DAY.match(usc_on) or usc_on > first_seen:
        return None
    floor = (dt.date.fromisoformat(first_seen) - dt.timedelta(days=DECIDED_WINDOW_DAYS)).isoformat()
    return usc_on if usc_on >= floor else None


def office_day(first_seen: str) -> str:
    """The day a change whose notice gives no date is counted on: the last day USCIS's offices were open, the day the
    sample saw it or before, so a weekend or a day off never collects what the days before it did."""
    from lib_holidays import is_dol_workday

    day = dt.date.fromisoformat(first_seen)
    while not is_dol_workday(day):
        day -= dt.timedelta(days=1)
    return day.isoformat()


def undated_moves(db, since: str, unread_only: bool = False) -> dict[str, dict[tuple[str, str], bool]]:
    """The moves first seen since `since` that a notice can still date, as {receipt: {(sighting day, status): whether
    its notice was never read}}: those with no day yet, and (unless `unread_only`) those still on their sighting day,
    which a later check can bring a date for. One read a day, through the sighting-day index."""
    from lib_db import query_rows

    out: dict[str, dict[tuple[str, str], bool]] = {}
    which = "decided_on IS NULL" if unread_only else "(decided_on IS NULL OR decided_on = on_day)"
    days = [str(r[0]) for r in query_rows(db, "SELECT DISTINCT on_day FROM uscis_sample_events WHERE on_day >= ?", [since])]
    for day in days:
        for receipt, status, decided_on in query_rows(db, "SELECT receipt, to_status, decided_on FROM uscis_sample_events "
                                                          f"WHERE on_day = ? AND {which}", [day]):
            out.setdefault(str(receipt), {})[(day, str(status))] = decided_on is None
    return out


def rechain(db, since: str) -> int:
    """Moves first seen since `since` that say a case left a state it had already left: their "from" becomes where the
    move before them took the case. A load stopped between its moves and its cases left the next one comparing with the
    old state, so on Dec 2 to 7 2026 a card produced after a Nov 28 approval read as a second approval, from "waiting"
    (1,235 I-485s). Returns how many were put right. One read a day; writes by key."""
    from lib_db import query_rows, run_stmts, stmt

    fixed = 0
    days = [str(r[0]) for r in query_rows(db, "SELECT DISTINCT on_day FROM uscis_sample_events WHERE on_day >= ?", [since])]
    before = ("SELECT p.{} FROM uscis_sample_events p WHERE p.receipt = e.receipt AND p.on_day < e.on_day "
              "ORDER BY p.on_day DESC LIMIT 1")
    for day in days:
        for grp in ("approved", "denied"):
            rows = query_rows(db, f"SELECT e.receipt, e.to_status, ({before.format('to_grp')}) AS held, ({before.format('to_status')}) "
                                  "FROM uscis_sample_events e WHERE e.on_day = ? AND e.to_grp = ? AND e.from_grp IS NOT e.to_grp",
                              [day, grp])
            stmts = [stmt("UPDATE uscis_sample_events SET from_grp = ?, from_status = ? WHERE receipt = ? AND on_day = ? AND to_status = ?",
                          [grp, was, receipt, day, status]) for receipt, status, held, was in rows if held == grp]
            if stmts:
                run_stmts(db, stmts, per_request=500, one_commit=True)
                fixed += len(stmts)
    return fixed


def rows_of_receipts(path: str, wanted):
    """The history rows of the receipts in `wanted`, read past the other 28 million without parsing them."""
    with open_csv(path) as f:
        next(f, None)
        for line in f:
            if line[:RECEIPT_LEN] in wanted:
                yield from csv.reader([line])


def redate_statements(rows, undated: dict[str, dict[tuple[str, str], bool]]):
    """One small write per undated move whose notice dates it, or whose notice, read for the first time, gives no date
    (office_day): a primary-key update, never a scan, so no write holds
    the database's lock for long (Dec 7 2026: a day-wide UPDATE with lookups ran on in the database for 20 minutes after
    its client was stopped, and no write could commit). `rows` are history rows, in HISTORY_FIELDS' order."""
    from lib_db import stmt

    for receipt, _form, status, _grp, usc_on, first, _last, _office in rows:
        never_read = undated.get(receipt, {}).get((first, status))
        if never_read is None:
            continue
        day = decided_day(first, usc_on) or office_day(first)
        if day == first and not never_read:
            continue
        yield stmt("UPDATE uscis_sample_events SET decided_on = ? WHERE receipt = ? AND on_day = ? AND to_status = ?",
                   [day, receipt, first, status])


def redate(db, history_path: str, since: str, budget_s: float = REDATE_BUDGET_S) -> tuple[str, bool]:
    """Date the moves first seen since `since` by USCIS's own notices, from a history file: a note for the run, and
    whether every one was dated. Only the moves not dated yet are read and written: until Dec 22 2026 each night walked
    the whole file and every move of the month again, ran out of its five minutes, and said "ok", so most decisions
    stood on the day the sample saw them (Dec 10: 2,884 I-485 approvals, of which USCIS dated 1,475 that day)."""
    if not os.path.exists(history_path):
        return ", no history file to date decisions from", False
    ensure_events(db)
    again = rechain(db, since)
    if again:
        print(f"{again:,} moves said a case left a state it had already left: put right")
    undated = undated_moves(db, since)
    stmts = Drained(redate_statements(rows_of_receipts(history_path, undated), undated))
    stopped = run_guarded(db, stmts, time.time(), per_request=500, budget_s=budget_s)
    if stmts.done:
        return ", decisions dated by USCIS's notices", True
    return f", DECISIONS NOT ALL DATED ({stopped}): their days read late until the next load", False


class BlockApprovals:
    """An online block's approvals by day, from the history file: the ones seen as a change, and the ones already there
    when the case was first read, which no count of changes holds."""

    def __init__(self, since: str):
        self.since, self.seen, self.missed = since, {}, {}

    def add(self, line: bytes, grp: bytes, was: bytes | None, usc_on: bytes, first: bytes) -> None:
        """One row of the file: `was` is the group before it, None on a case's first row."""
        if grp != b"approved" or was == b"approved" or first < self.since.encode() or line[:3] != b"IOE":
            return
        day = decided_day(first.decode(), usc_on.decode()) or first.decode()
        if was is None and usc_on:
            # A first reading comes any time after the approval: its notice's own day, however old, is the day missed.
            day = usc_on.decode()
        if day >= self.since:
            days = (self.missed if was is None else self.seen).setdefault(line[:8].decode(), {})
            days[day] = days.get(day, 0) + 1

    def whole_from(self) -> dict[str, str]:
        """The first day each block's approvals are all but wholly seen from, for a block with a day that missed more than
        MISSED_SHARE of them (and more than a stray few): counted before it, a day would read too low."""
        out = {}
        for block, missed in self.missed.items():
            seen = self.seen.get(block, {})
            short = [day for day, n in missed.items() if n > max(MISSED_FEW, MISSED_SHARE * (n + seen.get(day, 0)))]
            if short:
                out[block] = (dt.date.fromisoformat(max(short)) + dt.timedelta(days=1)).isoformat()
        return out


def history_moves(path: str, since: str, tally: BlockApprovals):
    """Each change first seen since `since`, as the history file tells it: (the row before it, the row), in the file's
    order. A case that changed twice between two loads is two changes here, where the cases file shows only the last.
    Every row also goes to `tally`. One pass; only the rows of a recent change are taken apart in full."""
    before, group, day_from = b"", b"", since.encode()
    with open_plain(path) as f:
        if tuple(next(f, b"").decode().strip().split(",")) != HISTORY_FIELDS:
            raise SampleError("sample-history.csv hasn't the columns the site knows")
        for line in f:
            if line.rstrip().endswith(b'"'):
                # An office can hold a comma, in quotes: that row is taken apart to find its days.
                was_group, (group, usc_on, day) = group, (part.encode() for part in next(csv.reader([line.decode()]))[3:6])
            else:
                was_group, (group, usc_on, day) = group, line.rsplit(b",", 5)[1:4]
            same = line[:RECEIPT_LEN] == before[:RECEIPT_LEN]
            tally.add(line, group, was_group if same else None, usc_on, day)
            if same and day >= day_from:
                was, now = (next(csv.reader([part.decode()])) for part in (before, line))
                if len(now) != len(HISTORY_FIELDS) or now[3] not in GROUPS or not DAY.match(now[5]):
                    raise SampleError("sample-history.csv holds a change that isn't a status, a group and a day")
                yield was, now
            before = line


def sync_moves(db, path: str, today: dt.date, budget_s: float = REDATE_BUDGET_S) -> tuple[int, str | None]:
    """The last days' changes brought in line with the history file, after every load and in any hour: one the table
    lacks is added with its day, and one that names the wrong status before it is put right. The cases table loads at
    night only, so a day's approvals reached no page until the next morning (Dec 28 2026); and its changes are the last
    status against the one held, so an approval and its card in one night read as a single change. Keyed writes, a few
    hundred a request. Returns how many it wrote and why it stopped, if it did."""
    from lib_db import query_rows, read_doc, stmt, write_doc

    last = (read_doc(db, WHOLE_FROM_KEY) or {}).get("as_of")
    missed = max(0, (today - dt.date.fromisoformat(last)).days) if last else REFINE_DAYS
    back = min(REFINE_DAYS, missed + MOVES_BACK_DAYS)
    since = (today - dt.timedelta(days=back)).isoformat()
    held = {}
    for i in range(back + 1):
        day = (today - dt.timedelta(days=i)).isoformat()
        for receipt, status, was in query_rows(db, "SELECT receipt, to_status, from_status FROM uscis_sample_events "
                                                   "WHERE on_day = ?", [day]):
            held[(str(receipt), day, str(status))] = was
    tally = BlockApprovals((today - dt.timedelta(days=REFINE_DAYS)).isoformat())
    wrote = 0

    def statements():
        nonlocal wrote
        for was, (receipt, form, status, grp, usc_on, first, _last, _office) in history_moves(path, since, tally):
            key = (receipt, first, status)
            if held.get(key, "") == was[2]:
                continue
            wrote += 1
            if key in held:
                yield stmt("UPDATE uscis_sample_events SET from_grp = ?, from_status = ?, from_first = ?, from_last = ? "
                           "WHERE receipt = ? AND on_day = ? AND to_status = ?", [was[3], was[2], was[5], was[6], *key])
            else:
                yield stmt("INSERT OR IGNORE INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, from_status, "
                           "to_status, form, from_first, from_last, decided_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                           [receipt, first, was[3], grp, was[2], status, form or None, was[5], was[6],
                            decided_day(first, usc_on) or office_day(first)])

    stmts = Drained(statements())
    stopped = run_guarded(db, stmts, time.time(), per_request=500, budget_s=budget_s)
    if stmts.done:
        write_doc(db, WHOLE_FROM_KEY, {"as_of": today.isoformat(), "from": tally.since, "blocks": tally.whole_from()})
    return wrote, None if stmts.done else stopped


def date_new_moves(db, folder: str, budget_s: float = REDATE_BUDGET_S) -> int:
    """The last days' changes from the history file sent beside the cases (sync_moves), then a day for each move a load
    has just written, then the days counted again. Its own step, in any hour: inside the history's step it waited on
    that step's 45 minutes of writes and its night window, and a night without them left a day's moves undated (Dec 25
    2026). A few small keyed writes a request. Returns the exit code: 1 when some moves are still undated."""
    from lib_days import today_et
    from lib_db import note_pages_changed, record_run

    started, run = time.time(), f"{SCRIPT}:dates"
    ensure_events(db)
    since = (today_et() - dt.timedelta(days=REFINE_DAYS)).isoformat()
    sent = os.path.join(folder, "sample-history.csv")
    path = sent if os.path.exists(sent) else kept_copy(folder, "sample-history.csv")
    synced, wrote = "", 0
    if path:
        wrote, short = sync_moves(db, path, today_et(), budget_s)
        if wrote:
            synced = f"{wrote:,} of the last days' changes put in from the history" + (f", stopped: {short}" if short else "")
            note_pages_changed(synced)
    undated = undated_moves(db, since, unread_only=True)
    waiting = sum(len(v) for v in undated.values())
    if not waiting:
        # The days are counted once a day even so: every count they feed stops at the last finished day, which moves at
        # midnight. The history's step counts them too, but only when it gets to its end (Dec 30 2026: cut short, and forty
        # figures by day still told the day before's).
        if not days_counted_on(db, today_et()):
            cases = kept_copy(folder, "sample-cases.csv")
            counted = write_day_figures(db, cases, settled_day(cases))
            synced = f"{synced}; {counted}" if synced else counted
            note_pages_changed("the figures by day")
        print(synced or "every change seen has its day")
        return 0 if not synced or record_run(db, run, status="ok", rows_written=wrote, note=synced, started_at=started) else 1
    stopped = None
    if path:
        stmts = Drained(redate_statements(rows_of_receipts(path, undated), undated))
        stopped = run_guarded(db, stmts, started, per_request=500, budget_s=budget_s)
        stopped = None if stmts.done else stopped
    left = sum(len(v) for v in undated_moves(db, since, unread_only=True).values())
    note = f"{waiting - left:,} changes dated by USCIS's notices"
    if left:
        why = stopped or ("no history file" if not path else "not in the history file")
        note += f", {left:,} STILL UNDATED ({why}): no daily count takes them until a later load dates them"
    cases = kept_copy(folder, "sample-cases.csv")
    note += (f"; {synced}" if synced else "") + f"; {write_day_figures(db, cases, settled_day(cases))}"
    print(note)
    note_pages_changed(f"{waiting - left:,} changes dated")
    # A handful can miss the file (a number typed into the lookup since the export); more than that is a broken step.
    whole = stopped is None and bool(path) and left <= max(UNDATED_FLOOR, waiting // 100)
    recorded = record_run(db, run, status="ok" if whole else "failed", rows_written=waiting - left, note=note[:500],
                          started_at=started)
    return 0 if recorded and whole else 1


def made_after(made_at, loaded_at) -> bool:
    """Whether an export was made after the last load finished: a later export of the same day is new data (Nov 26
    2026: the morning's export missed a block the census walked an hour later). Unreadable either way, it isn't."""
    try:
        made = dt.datetime.fromisoformat(str(made_at))
        return made.tzinfo is not None and made.timestamp() * 1000 > int(loaded_at)
    except (TypeError, ValueError):
        return False


# A month may set aside a few cases (a status no group takes); past this many, more set aside than counted means the
# rule dropping them is broken (Nov 30 2026: 202,485 of October's set aside, online I-140s 0% approved for 30.4%).
SET_ASIDE_FLOOR = 1_000


def check_set_aside(by_month: dict) -> None:
    """Refuse month figures where a month sets aside more cases than its forms count, past SET_ASIDE_FLOOR."""
    for month, m in by_month.items():
        if not isinstance(m, dict):
            continue
        skipped = m.get("_skipped") or 0
        counted = sum(v.get("counted", 0) for k, v in m.items() if not k.startswith("_") and isinstance(v, dict))
        if isinstance(skipped, (int, float)) and skipped >= SET_ASIDE_FLOOR and skipped > counted:
            raise SampleError(f"{month} set aside {int(skipped):,} cases and counted {counted:,}: the rule that sets cases "
                              "aside is dropping most of them")


def is_repeat(figures: dict, last: dict | None) -> bool:
    """Whether the last load already stored this export: the same day's, made no later than that load."""
    return bool(last) and figures.get("as_of") == last.get("as_of") and not made_after(figures.get("made_at"), last.get("loaded_at"))


def check_figures(figures: dict, *, last: dict | None, cases_read: int) -> None:
    """Raises SampleError for anything the site mustn't show."""
    as_of = figures.get("as_of")
    if not isinstance(as_of, str) or not DAY.match(as_of):
        raise SampleError("sample-figures.json names no day")
    if figures.get("cases") != cases_read:
        raise SampleError(f"the figures count {figures.get('cases')} cases and the cases file holds {cases_read}")
    if not isinstance(figures.get("by_month"), dict) or not isinstance(figures.get("by_block"), dict):
        raise SampleError("sample-figures.json lacks its month or block estimates")
    check_issued(figures.get("issued", []))
    check_set_aside(figures["by_month"])
    if ANY_RECEIPT.search(json.dumps(figures)):
        raise SampleError("sample-figures.json holds a receipt number; only a number's own lookup may show one")
    if last and as_of != last.get("as_of"):
        if as_of < str(last.get("as_of")):
            raise SampleError(f"the files are for {as_of}, older than the last load's {last.get('as_of')} (out of order)")
        if cases_read < SHRINK_FLOOR * int(last.get("cases") or 0):
            raise SampleError(f"{cases_read:,} cases against the last load's {last.get('cases'):,}: a shrink past 5%")


BLOCK = re.compile(r"^[A-Z]{3}[0-9]{2}$")


def check_issued(runs) -> None:
    """The cases issued between census runs (counted in the sample's own export, Nov 25 2026): each run a day, a block (three letters
    and two digits), a count, the hours since the last edge and the count by form, adding up. Raises SampleError."""
    if not isinstance(runs, list):
        raise SampleError("sample-figures.json's issued runs aren't a list")
    for r in runs:
        ok = (isinstance(r, dict) and isinstance(r.get("day"), str) and DAY.match(r["day"])
              and isinstance(r.get("block"), str) and BLOCK.match(r["block"])
              and isinstance(r.get("issued"), int) and r["issued"] >= 0
              and isinstance(r.get("hours"), (int, float)) and r["hours"] > 0
              and isinstance(r.get("by_form"), dict)
              and all(isinstance(k, str) and isinstance(v, int) and v >= 0 for k, v in r["by_form"].items())
              and sum(r["by_form"].values()) == r["issued"])
        if not ok:
            raise SampleError(f"sample-figures.json holds a malformed issued run: {json.dumps(r)[:120]}")


def diff_cases(prev: dict[str, dict], new: dict[str, dict]) -> tuple[list[dict], list[str], list[dict]]:
    """Rows to upsert (new or changed), receipts to delete (gone from the file), and moves (a changed status)."""
    upserts, events = [], []
    for r, row in new.items():
        old = prev.get(r)
        if old == row:
            continue
        upserts.append(row)
        if old and old["status"] != row["status"]:
            events.append({"receipt": r, "on_day": row["since_on"], "from_grp": old["grp"], "to_grp": row["grp"],
                           "from_status": old["status"], "to_status": row["status"], "form": row["form"],
                           "from_first": old["since_on"], "from_last": old["checked_on"]})
    deletes = sorted(set(prev) - set(new))
    return upserts, deletes, events


class EbSplit:
    """Each online block's I-485s filed with an I-485J, inferred from the receipt numbers (scripts/lib_eb_split.py)."""

    def __init__(self) -> None:
        from lib_eb_split import BlockSplits

        self._splits = BlockSplits()
        self.out = self._splits.out

    def add(self, r: str, row) -> None:
        self._splits.add(r, row["form"], row["grp"])


BLOCK_ROWS_DDL = ("CREATE TABLE IF NOT EXISTS uscis_sample_block_rows (kind TEXT NOT NULL, block TEXT NOT NULL, "
                  "as_of TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, block))")


def write_block_rows(db, as_of: str, kinds: dict[str, dict], prune: bool = True) -> None:
    """Each block's part of the figures in a row of its own, by kind ("online", "paper", "mix"), so a block page reads
    one row by its key: its part of a 2.5 to 4.7 MB document cost SQLite a parse of the whole of it, 19 ms against 5 ms,
    about 600 times an hour each (Nov 30 2026). A kind's new rows go in first, then the rows its older loads left, so a
    page always finds one; a page that finds none reads the document. `prune` False (an asked block's own load, `blocks`)
    writes the blocks given and leaves every other row as it is."""
    from lib_db import run_stmts, stmt

    db.execute(BLOCK_ROWS_DDL)
    for kind, by_block in kinds.items():
        if not isinstance(by_block, dict):
            continue
        run_stmts(db, (stmt("INSERT OR REPLACE INTO uscis_sample_block_rows (kind, block, as_of, json) VALUES (?, ?, ?, ?)",
                            [kind, block, as_of, json.dumps(part, separators=(",", ":"))])
                       for block, part in by_block.items()), one_commit=True)
        if prune:
            db.execute("DELETE FROM uscis_sample_block_rows WHERE kind = ? AND as_of <> ?", [kind, as_of])


# The paper blocks' document reached 4,739,629 bytes on Dec 1 2026, and one over the database's limit (lib_db.VALUE_LIMIT)
# fails the whole load. Past this size a document is stored without its by_block, which the pages read from each
# block's own row (uscis_sample_block_rows), written first.
DOC_SLIM_AT = VALUE_LIMIT * 9 // 10


def fit_doc(key: str, doc: dict) -> dict:
    """The document as it's stored: whole, or past DOC_SLIM_AT without its by_block (its day, groups and block count
    kept), each block then in its own row."""
    size = len(json.dumps(doc, separators=(",", ":")))
    if size <= DOC_SLIM_AT or not isinstance(doc.get("by_block"), dict):
        return doc
    print(f"{key}: {size:,} bytes, past {DOC_SLIM_AT:,}: stored without by_block, its {len(doc['by_block']):,} blocks in their rows")
    return {**{k: v for k, v in doc.items() if k != "by_block"}, "blocks": len(doc["by_block"])}


# The paper receipts that name a service center, and the forms whose figures a page shows by center.
CENTER_PREFIXES = {"LIN": "NSC", "SRC": "TSC"}
CENTER_FORMS = ("I-140",)


def center_figures(paper: dict) -> dict:
    """Each service center's checks by form, summed over its paper blocks' figures: cases checked, and the block
    figures' own estimate of how many of the center's cases are approved, denied or still waiting. Read from the
    figures in hand, so no page adds up blocks or reads the cases."""
    out: dict[str, dict] = {}
    for block, forms in paper.items():
        code = CENTER_PREFIXES.get(str(block)[:3])
        if not code:
            continue
        for form in CENTER_FORMS:
            f = forms.get(form) if isinstance(forms, dict) else None
            if not isinstance(f, dict) or not f.get("counted"):
                continue
            to = out.setdefault(code, {}).setdefault(form, {"counted": 0, "total": 0.0, **{
                g: {"estimated": 0.0, "low": 0.0, "high": 0.0} for g in ("approved", "denied", "waiting")}})
            total = sum(g.get("estimated") or 0 for g in f["groups"].values())
            to["counted"] += f["counted"]
            to["total"] += total
            for grp in ("approved", "denied", "waiting"):
                g = f["groups"].get(grp) or {}
                to[grp]["estimated"] += g.get("estimated") or 0
                # Each block's range in cases, added up: wider than the true range of the sum, never narrower.
                to[grp]["low"] += (g.get("low") or 0) * total
                to[grp]["high"] += (g.get("high") or 0) * total
    whole = lambda v: {k: round(x) for k, x in v.items()} if isinstance(v, dict) else round(v)  # noqa: E731
    return {code: {form: {k: whole(v) for k, v in f.items()} for form, f in by.items()} for code, by in out.items()}

def months_by_kind():
    """Each I-485's filing month counted again by the petition it was filed with (scripts/lib_i485_filed_with.py)."""
    from lib_i485_filed_with import MonthsByKind

    return MonthsByKind(OPEN_GROUPS)


def write_figures(db, figures: dict, cases: int, mix: dict[str, list[list]] | None = None,
                  reached: dict[str, list[dict]] | None = None, eb: dict[str, dict] | None = None,
                  by_kind: dict[str, dict] | None = None) -> None:
    from lib_db import stamp_freshness, write_doc

    paper = figures.get("by_paper_block")
    # Each block's rows first, so a document stored without its by_block always has them to stand on.
    write_block_rows(db, figures["as_of"], {"online": figures["by_block"], "paper": paper if isinstance(paper, dict) else None,
                                            **({"mix": mix} if mix is not None else {})})
    if isinstance(paper, dict):
        write_doc(db, "uscis_sample_centers", {"as_of": figures["as_of"], "centers": center_figures(paper)})
    if eb is not None:
        write_doc(db, "uscis_sample_eb_split", {"as_of": figures["as_of"], "by_block": eb})
    if mix is not None:
        # Its day alone: the counts are the rows written above. With every block in it the document passed SQLite's value
        # limit on Dec 30 2026 (4.9 MB the night before), and the load stopped there.
        write_doc(db, "uscis_sample_block_mix", {"as_of": figures["as_of"], "blocks": len(mix)})
    if reached is not None:
        write_doc(db, "uscis_sample_reached", {"as_of": figures["as_of"], "forms": reached})

    write_doc(db, "uscis_sample_months", {"as_of": figures["as_of"], "groups": figures.get("groups"),
                                          "by_month": figures["by_month"],
                                          **({"kinds": {"I-485": by_kind}} if by_kind else {})})
    write_doc(db, "uscis_sample_blocks", fit_doc("uscis_sample_blocks", {"as_of": figures["as_of"], "groups": figures.get("groups"),
                                                                         "by_block": figures["by_block"]}))
    # Paper lockbox blocks' estimates (Nov 29 2026) in a document of their own, so no online chart or list mixes them in.
    if isinstance(paper, dict):
        write_doc(db, "uscis_sample_paper_blocks", fit_doc("uscis_sample_paper_blocks", {
            "as_of": figures["as_of"], "groups": figures.get("groups"), "by_block": paper}))
    if figures.get("issued"):
        write_doc(db, "uscis_sample_issued", {"as_of": figures["as_of"], "runs": figures["issued"]})
    # The sample's frozen month estimates (denial share, share pending over six months, months to decision), scored against
    # USCIS's monthly report (R4, Dec 8 2026). Figures made before then carry none: the kept document stays.
    if isinstance(figures.get("frozen"), dict):
        write_doc(db, "uscis_sample_month_estimates", {"as_of": figures["as_of"], "months": figures["frozen"],
                                                        "unread": list(figures.get("frozen_unread") or [])})
    write_doc(db, "uscis_sample", {"as_of": figures["as_of"], "cases": cases, "made_at": figures.get("made_at"),
                                   "loaded_at": int(time.time() * 1000)})
    stamp_freshness(db, DATASET, as_of=figures["as_of"], source="USCIS Case Status Online, a spread of receipt numbers",
                    cadence="Daily", note=f"{cases:,} cases", max_age_days=3)


# ---- The newest whole day's moves, by block (B3, Dec 1 2026) ----
# A move carries the day the sample first saw the new status, so a day is whole once the next morning's load is in: the
# day before the load's own Eastern day. Counted by the receipt's first nine characters, which hold its block by the
# site's one rule (block_of), so no join to each receipt's case: that join took 6.4 s for Nov 30's 61,000 moves on the
# live database, the prefix count 0.13 s.
MOVES_BLOCKS_MAX = 1000
DAY_MOVES_SQL = ("SELECT substr(receipt, 1, 9), to_grp, to_status, COUNT(*) FROM uscis_sample_events "
                 "WHERE on_day = ? GROUP BY 1, 2, 3")


def day_moves(rows) -> list[list]:
    """[block, moves, [[group, status, n], ...]] for each block, most moves first; a number with no block is left out."""
    by: dict[str, dict[tuple[str, str], int]] = {}
    for prefix, grp, status, n in rows:
        block = block_of((str(prefix or "") + "0000")[:13])
        if not block:
            continue
        here = by.setdefault(block, {})
        here[(grp, status)] = here.get((grp, status), 0) + int(n)
    out = [[b, sum(c.values()), sorted(([g, s, n] for (g, s), n in c.items()), key=lambda x: (-x[2], x[0], x[1]))]
           for b, c in by.items()]
    return sorted(out, key=lambda x: (-x[1], x[0]))


def write_day_moves(db, today: str) -> int:
    """Write the day before `today`'s moves as uscis_sample_day_moves, the most-moved MOVES_BLOCKS_MAX blocks named and
    the rest counted; return the day's moves. A day with none keeps the last document (a load that brought no moves)."""
    from lib_db import query_rows, write_doc

    day = (dt.date.fromisoformat(today) - dt.timedelta(days=1)).isoformat()
    blocks = day_moves(query_rows(db, DAY_MOVES_SQL, [day]))
    if not blocks:
        return 0
    total = sum(b[1] for b in blocks)
    # counted_at: when this list was counted, for the page's "Counted" line. The load's own time can't stand in: a load
    # that fails before this step leaves its time newer than the list (Dec 1 2026).
    write_doc(db, "uscis_sample_day_moves", {"day": day, "total": total, "blocks": blocks[:MOVES_BLOCKS_MAX],
                                             "more": max(0, len(blocks) - MOVES_BLOCKS_MAX),
                                             "counted_at": int(time.time() * 1000)})
    return total


# ---- Decisions by weekday, for /uscis-decisions ----
# ---- The newest day our checks have finished with ----
# A decision turns up when its case is next looked at, so a day's count is whole only once nearly every open case has
# been looked at after it. That usually takes two or three days, and longer when the checks run slow: at half pace on
# Dec 21 and 22 2026, a sixth of the open cases hadn't been looked at in three days, and "this week against last" read
# 28% fewer approvals for it. So the day is measured from the cases file on every load, never assumed.
SETTLED_SHARE = 0.95


def settled_day(cases_path: str | None) -> dt.date | None:
    """The newest day after which at least SETTLED_SHARE of the open cases have been looked at again; None with no file
    or no open case. One pass, read from each line's two ends: 29.5 million lines parsed whole took minutes."""
    if not cases_path:
        return None
    looked: dict[str, int] = {}
    with open_csv(cases_path) as f:
        if tuple(next(f, "").rstrip("\r\n").split(",")) != CASE_FIELDS:
            raise SampleError("sample-cases.csv has other columns than expected")
        for line in f:
            head, checked_on, _since, _month, _kind = line.rsplit(",", 4)
            if head.split(",", 3)[2] in OPEN_GROUPS:
                looked[checked_on] = looked.get(checked_on, 0) + 1
    total, after = sum(looked.values()), 0
    for day in sorted(looked, reverse=True):
        # `after` counts the cases looked at later than `day`.
        if after >= SETTLED_SHARE * total:
            return dt.date.fromisoformat(day)
        after += looked[day]
    return dt.date.fromisoformat(min(looked)) - dt.timedelta(days=1) if looked else None


# Whole weeks, Monday to Sunday, from the first the sample watched, at most WEEKDAY_WEEKS, up to the last whose Sunday
# our checks have finished with (settled_day).
# A federal holiday isn't an ordinary weekday: it's left out and counted apart.
WEEKDAY_FROM = "2026-11-30"
# The first calendar month the sample watched from its first day.
WHOLE_MONTHS_FROM = "2026-12-01"
WEEKDAY_WEEKS = 12
# A sample whose newest change is older than this has stopped: no month so far is written from it.
SETTLE_DAYS = 3
WEEKDAY_FORM_FLOOR = 1000
WEEKDAY_SQL = ("SELECT form, to_grp, COUNT(*) FROM uscis_sample_events WHERE decided_on = ? "
               "AND to_grp IN ('approved', 'denied') AND from_grp IS NOT to_grp GROUP BY 1, 2")


def weekday_window(settled: dt.date) -> tuple[dt.date, dt.date] | None:
    """The first Monday and last Sunday counted, or None before a whole week has settled."""
    last = settled - dt.timedelta(days=(settled.weekday() + 1) % 7)
    first = max(dt.date.fromisoformat(WEEKDAY_FROM), last - dt.timedelta(days=7 * WEEKDAY_WEEKS - 1))
    return (first, last) if first < last else None


def write_weekdays(db, settled: dt.date | None) -> int:
    """Write 'uscis_sample_weekdays': for every form together and each busy one, each weekday's approvals and denials
    and how many such days were counted. One small read a day, through the decided-day index. Returns the days read."""
    from lib_db import query_rows, write_doc
    from lib_holidays import is_federal_holiday

    window = weekday_window(settled) if settled else None
    if window is None:
        return 0
    first, last = window
    days, holidays = [0] * 7, []
    forms: dict[str, list[list[int]]] = {}
    day = first
    while day <= last:
        if is_federal_holiday(day):
            holidays.append(day.isoformat())
        else:
            days[day.weekday()] += 1
            for form, grp, n in query_rows(db, WEEKDAY_SQL, [day.isoformat()]):
                for key in {"", str(form or "")}:
                    forms.setdefault(key, [[0, 0] for _ in range(7)])[day.weekday()][grp == "denied"] += int(n)
        day += dt.timedelta(days=1)
    kept = {k: v for k, v in sorted(forms.items()) if k == "" or sum(map(sum, v)) >= WEEKDAY_FORM_FLOOR}
    if "" not in kept:
        return 0
    write_doc(db, "uscis_sample_weekdays", {"from": first.isoformat(), "to": last.isoformat(), "days": days,
                                            "holidays": holidays, "forms": kept})
    return sum(days)


# ---- This week against last, for /uscis-decisions and the form pages ----
# The newest seven days our checks have finished with (settled_day), against the seven before them: both are whole, so a
# drop is USCIS's. Counting the newest seven days against last week "at the same age" (until Dec 24 2026) read a slow
# spell of our own checks as a USCIS slowdown.
WEEKS_FORM_FLOOR = 50
WEEKS_SQL = ("SELECT form, to_grp, COUNT(*) FROM uscis_sample_events WHERE decided_on = ? "
             "AND to_grp IN ('approved', 'denied') AND from_grp IS NOT to_grp GROUP BY 1, 2")
# Past this many days, the newest finished week is no longer "this week", and nothing is compared.
WEEK_MAX_AGE = 7


def write_two_weeks(db, settled: dt.date | None, today: dt.date) -> int:
    """Write 'uscis_sample_two_weeks': for every form together and each busy one, the approvals and denials of each of
    the seven days to `settled`, and of the seven before them. Returns the newest week's count."""
    from lib_db import query_rows, write_doc
    from lib_holidays import is_federal_holiday

    # A sample that stopped days ago has no "this week".
    if not settled or (today - settled).days > WEEK_MAX_AGE:
        return 0
    end = settled
    days = [end - dt.timedelta(days=6 - i) for i in range(7)]
    forms: dict[str, dict[str, list[list[int]]]] = {}
    for week, back in (("now", 0), ("before", 7)):
        for i, day in enumerate(days):
            on = (day - dt.timedelta(days=back)).isoformat()
            for form, grp, n in query_rows(db, WEEKS_SQL, [on]):
                for key in {"", str(form or "")}:
                    both = forms.setdefault(key, {w: [[0, 0] for _ in range(7)] for w in ("now", "before")})
                    both[week][i][grp == "denied"] += int(n)
    kept = {k: v for k, v in sorted(forms.items())
            if k == "" or max(sum(map(sum, v["now"])), sum(map(sum, v["before"]))) >= WEEKS_FORM_FLOOR}
    if "" not in kept:
        return 0
    shut = [d.isoformat() for back in (0, 7) for d in (x - dt.timedelta(days=back) for x in days) if is_federal_holiday(d)]
    write_doc(db, "uscis_sample_two_weeks", {"from": days[0].isoformat(), "to": end.isoformat(), "holidays": sorted(shut),
                                             "forms": kept})
    return sum(map(sum, kept[""]["now"]))


# ---- What USCIS did each day, by kind of change ----
# Every change the sample saw, by USCIS's own day for it, sorted by scripts/lib_move_kinds.py: a day of file moves is
# told apart from a day of decisions. One read a day through the decided-day index; the newest days are still filling.
DAILY_MOVES_DAYS = 62
DAILY_MOVES_FLOOR = 500
DAILY_MOVES_SQL = ("SELECT form, from_grp, to_grp, to_status, COUNT(*) FROM uscis_sample_events WHERE decided_on = ? "
                   "GROUP BY 1, 2, 3, 4")


DAILY_MOVES_KEY = "uscis_sample_daily_moves"


def days_counted_on(db, day: dt.date) -> bool:
    """Whether write_day_figures has run on this Eastern day, by the stamp on the largest document it writes."""
    from lib_db import et_date

    return et_date(db.scalar("SELECT computed_at FROM perm_docs WHERE key = ?", [DAILY_MOVES_KEY])) == day.isoformat()


def write_daily_moves(db, settled: dt.date | None, today: dt.date) -> int:
    """Write 'uscis_sample_daily_moves': each day's changes by kind, every form together and each busy one. Returns the
    changes counted; none keeps the last document."""
    from lib_db import query_rows, write_doc
    from lib_move_kinds import KINDS, daily_moves

    last = today - dt.timedelta(days=1)
    first = max(dt.date.fromisoformat(WEEKDAY_FROM), last - dt.timedelta(days=DAILY_MOVES_DAYS - 1))
    days = [(first + dt.timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
    forms = daily_moves({day: list(query_rows(db, DAILY_MOVES_SQL, [day])) for day in days}, DAILY_MOVES_FLOOR)
    total = sum(map(sum, forms[""]))
    if total and settled:
        write_doc(db, DAILY_MOVES_KEY, {"from": days[0], "to": days[-1], "settled": settled.isoformat(),
                                                   "kinds": KINDS, "forms": forms})
    return total


# ---- The month so far, and whose turn it is ----
# Each day of the month's approvals and denials by USCIS's own dates, and the month each approved case was filed, for
# every form together and each busy one. The filing months come from the cases file the load already holds: a lookup of
# every approved receipt in the table is 150,000 scattered reads of the live database.
MONTH_FORM_FLOOR = 50
MONTH_SQL = ("SELECT receipt, form, to_grp FROM uscis_sample_events WHERE decided_on = ? "
             "AND to_grp IN ('approved', 'denied') AND from_grp IS NOT to_grp AND on_day <= ?")
CASE_MONTH_AT = CASE_FIELDS.index("month")


# The same days kept for good, one document a form (DAYS_KEY + the form, "all" for every form), so a page can count any
# time frame without a scan. The first is WHOLE_MONTHS_FROM: before it the sample watched too few cases for a day's count
# to mean anything (0 approvals dated Nov 20 2026, 855 on Nov 23, 23,466 on Nov 30), and USCIS's own monthly report has
# those months.
DAYS_KEY = "uscis_decision_days:"
FORM_NAME = re.compile(r"^[A-Z]{1,3}-[0-9A-Z]{1,8}$")


def month_so_far(days: list[str], by_day: dict[str, list[tuple[str, str, str]]], filed: dict[str, str]) -> dict[str, dict]:
    """{form: {"days": [[approved, denied] a day], "filed": {filing month: approved}, "undated": approved with no filing
    month}}, "" for every form. A case decided twice in the month counts once, on its first day."""
    forms: dict[str, dict] = {}
    seen: set[tuple[str, str]] = set()
    for i, day in enumerate(days):
        for receipt, form, grp in by_day.get(day, ()):
            if (receipt, grp) in seen:
                continue
            seen.add((receipt, grp))
            for key in {"", form}:
                f = forms.setdefault(key, {"days": [[0, 0] for _ in days], "filed": {}, "undated": 0})
                f["days"][i][grp == "denied"] += 1
                if grp == "approved":
                    month = filed.get(receipt)
                    if month:
                        f["filed"][month] = f["filed"].get(month, 0) + 1
                    else:
                        f["undated"] += 1
    return {k: {**v, "filed": dict(sorted(v["filed"].items()))} for k, v in sorted(forms.items())}


def busy_forms(forms: dict[str, dict]) -> dict[str, dict]:
    """The forms with enough approvals in the month to show on their own."""
    return {k: v for k, v in forms.items() if k == "" or sum(d[0] for d in v["days"]) >= MONTH_FORM_FLOOR}


def write_decision_days(db, months: list[dict], settled: dt.date | None = None) -> int:
    """Put each whole-or-running month of `months` ({"month", "to", "forms"}, from month_so_far) into every form's
    'uscis_decision_days:' document: {"form", "from", "to", "settled", "months": {"2026-12": [[approved, denied] a day]}},
    `settled` the newest day our checks have finished with. A month is
    replaced whole, so a day that grew is right again, and a form with nothing decided in it gets its zeros, so its count
    runs to the same day as the rest. One read by a key range and one write a form. Returns the documents written."""
    from lib_db import query_rows, write_doc

    held = {str(k)[len(DAYS_KEY):]: json.loads(str(j)) for k, j in
            query_rows(db, "SELECT key, json FROM perm_docs WHERE key >= ? AND key < ?", [DAYS_KEY, DAYS_KEY[:-1] + ";"])}
    seen = {f or "all" for m in months for f in m["forms"] if not f or FORM_NAME.match(f)}
    for form in sorted(seen | set(held)):
        by_month = dict((held.get(form) or {}).get("months") or {})
        for m in months:
            got = m["forms"].get("" if form == "all" else form)
            length = len(m["forms"][""]["days"])
            by_month[m["month"]] = got["days"] if got else [[0, 0] for _ in range(length)]
        kept = dict(sorted(by_month.items()))
        newest = max(kept)
        write_doc(db, DAYS_KEY + form, {"form": form, "from": min(kept) + "-01",
                                        "to": f"{newest}-{len(kept[newest]):02d}", "months": kept,
                                        **({"settled": settled.isoformat()} if settled else {})})
    return len(seen | set(held))


def write_month_so_far(db, cases_path: str | None, today: dt.date, settled: dt.date | None = None) -> int:
    """Write 'uscis_sample_month_so_far' for the newest day's month, keeping the finished month before it under
    'before' (from the last write, so nothing is counted twice), and the same days in each form's own document
    (write_decision_days). Returns the month's approvals, every form."""
    from lib_db import query_rows, read_doc, write_doc
    from lib_holidays import is_federal_holiday

    newest = db.scalar("SELECT MAX(on_day) FROM uscis_sample_events WHERE on_day < ?", [today.isoformat()])
    if not cases_path or not newest or (today - dt.date.fromisoformat(str(newest))).days > SETTLE_DAYS:
        return 0
    end = dt.date.fromisoformat(str(newest))

    def counted(first: dt.date, last: dt.date) -> dict:
        days = [(first + dt.timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
        by_day = {d: [(str(r), str(f or ""), str(g)) for r, f, g in query_rows(db, MONTH_SQL, [d, end.isoformat()])] for d in days}
        wanted = {r for rows in by_day.values() for r, _f, g in rows if g == "approved"}
        filed = {row[0]: row[CASE_MONTH_AT] for row in rows_of_receipts(cases_path, wanted) if row[CASE_MONTH_AT]}
        return {"month": first.isoformat()[:7], "to": last.isoformat(),
                "holidays": [d for d in days if is_federal_holiday(dt.date.fromisoformat(d))],
                "forms": month_so_far(days, by_day, filed)}

    first = end.replace(day=1)
    now = counted(first, end)
    if "" not in now["forms"]:
        return 0
    fresh = [now]
    last_month = first - dt.timedelta(days=1)
    # The month before is read again while its last days can still grow, then kept as it was written: until a write has
    # seen our checks finish with its last day (`settled`), or for a week where nobody measures that.
    doc = read_doc(db, "uscis_sample_month_so_far") or {}
    held = doc.get("before") or {}
    full = str(doc.get("settled") or "") >= last_month.isoformat() if settled else end.day > 7
    before = held if held.get("month") == last_month.isoformat()[:7] and full else None
    if before is None and last_month.replace(day=1).isoformat() >= WHOLE_MONTHS_FROM:
        before = counted(last_month.replace(day=1), last_month)
        fresh.insert(0, before)
    write_decision_days(db, [m for m in fresh if "" in m["forms"]], settled)
    before = before and {**before, "forms": busy_forms(before["forms"])}
    now["forms"] = busy_forms(now["forms"])
    write_doc(db, "uscis_sample_month_so_far", {**now, "before": before, **({"settled": settled.isoformat()} if settled else {})})
    return sum(d[0] for d in now["forms"][""]["days"])


LETTERS_KEY = "uscis_decision_letters"
LETTERS_DAYS = 28


def decision_letters(by_day: dict[str, list[tuple[str, str, str]]]) -> dict[str, list[list]]:
    """{form: [[the receipt's three letters, approved, denied], the most decided first]}, "" for every form. A case
    decided twice counts once, by its newest decision."""
    from lib_floors import SHARE_MIN
    newest = {receipt: (form, grp) for day in sorted(by_day) for receipt, form, grp in by_day[day]}
    counts: dict[str, dict[str, list[int]]] = {}
    for receipt, (form, grp) in newest.items():
        for key in {"", form}:
            counts.setdefault(key, {}).setdefault(receipt[:3], [0, 0])[grp == "denied"] += 1
    return {form: sorted(([k, *n] for k, n in by.items()), key=lambda r: (-r[1] - r[2], r[0]))
            for form, by in sorted(counts.items()) if not form or sum(map(sum, by.values())) >= SHARE_MIN}


def write_decision_letters(db, settled: dt.date | None, dry_run: bool = False) -> int:
    """Write 'uscis_decision_letters': the decisions of the LETTERS_DAYS to the last finished day by the letters on the
    receipt, from the same rows as the daily counts, none before the first month watched whole. Returns the decisions
    counted; none keeps the last document."""
    from lib_db import query_rows, write_doc

    if not settled:
        return 0
    first = max(dt.date.fromisoformat(WHOLE_MONTHS_FROM), settled - dt.timedelta(days=LETTERS_DAYS - 1))
    days = [(first + dt.timedelta(days=i)).isoformat() for i in range((settled - first).days + 1)]
    forms = decision_letters({d: [(str(r), str(f or ""), str(g)) for r, f, g in query_rows(db, MONTH_SQL, [d, "9999-12-31"])] for d in days})
    total = sum(a + d for _, a, d in forms.get("", []))
    if dry_run:
        for form, rows in forms.items():
            print(form or "every form", rows)
    elif total:
        write_doc(db, LETTERS_KEY, {"from": days[0], "to": days[-1], "forms": forms})
    return total


def load_decision_letters(folder: str, dry_run: bool = False) -> int:
    """The decisions by receipt letters by hand; every load of the day figures writes them from then on. It reads the
    stored changes a day at a time through their index, so it runs in the night like the rest."""
    from lib_db import Database

    settled = settled_day(kept_copy(folder, "sample-cases.csv"))
    if not settled:
        print("no loaded sample-cases.csv to read the last finished day from")
        return 1
    print(f"{write_decision_letters(Database(), settled, dry_run):,} decisions to {settled}" + (" (dry run)" if dry_run else ""))
    return 0


def write_day_figures(db, cases_path: str | None, settled: dt.date | None) -> str:
    """Every figure counted by the day of USCIS's own notice, from the stored changes and the last loaded cases file:
    the weekdays, this week against last, the month so far, what USCIS did each day, the decisions by receipt letters,
    and who was approved out of the cases waiting (scripts/lib_open_odds.py).
    `settled` is that file's settled_day, read once a run. Returns a line for the run's note."""
    from lib_days import today_et
    from lib_open_odds import write_open_odds

    today = today_et()
    return (f"counted whole to {settled}, {write_weekdays(db, settled)} days by weekday, "
            f"{write_two_weeks(db, settled, today):,} decisions this week, "
            f"{write_month_so_far(db, cases_path, today, settled):,} approvals this month, "
            f"{write_daily_moves(db, settled, today):,} changes by day, "
            f"{write_decision_letters(db, settled):,} decisions by receipt letters, "
            f"{write_open_odds(db, open_csv, cases_path, settled, today):,} approvals out of the cases waiting")


def store_figures(db, folder: str, figures: dict, new: CaseFile, made: list) -> None:
    """Every figure of this load, and then the figures file itself as the loaded one (loaded/sample-figures.json): what
    tells people about a load reads that copy, since a newer export may already hold the name in the inbox (Dec 26 2026:
    the block emails waited for a day the pages couldn't show yet). `made`: what was counted from the cases (BlockMix, ReachedByMonth, EbSplit,
    months_by_kind)."""
    from lib_db import note_pages_changed

    write_figures(db, figures, len(new), *made)
    os.makedirs(os.path.join(folder, LOADED), exist_ok=True)
    kept = os.path.join(folder, LOADED, "sample-figures.json")
    with open(kept + ".tmp", "w", encoding="utf-8") as f:
        json.dump(figures, f)
    os.replace(kept + ".tmp", kept)
    note_pages_changed(f"the sample's figures of {figures.get('as_of')}")


def load(folder: str, dry_run: bool, figures_only: bool = False) -> int:
    with HeldFile(os.path.join(folder, "sample-cases.csv")) as cases:
        return load_held(folder, cases, dry_run, figures_only)


def load_held(folder: str, cases: HeldFile, dry_run: bool, figures_only: bool) -> int:
    from lib_db import Database, read_doc, record_run, write_doc

    started = time.time()
    db = Database()
    figures = json.load(open(os.path.join(folder, "sample-figures.json"), encoding="utf-8"))
    last = read_doc(db, "uscis_sample" if figures_only else "uscis_sample_load")
    # Before the file is read: 37 million cases take one of the server's two cores for five minutes (Dec 27 2026, 7 AM).
    if is_repeat(figures, last):
        print(f"already loaded {figures['as_of']}; nothing to do")
        return 0
    new = CaseFile(cases)
    # Counted in the same read that checks the file, before anything is written.
    made = new.count(BlockMix(), ReachedByMonth(str(figures.get("as_of") or "")), EbSplit(), months_by_kind())
    check_figures(figures, last=last, cases_read=len(new))
    if figures_only:
        print(f"{figures['as_of']}: the figures for {len(new):,} cases" + (" (dry run)" if dry_run else ""))
        if not dry_run:
            store_figures(db, folder, figures, new, made)
            record_run(db, SCRIPT, status="ok", rows_written=3, note=f"{figures['as_of']}: figures only", started_at=started)
        return 0
    prev_path = kept_copy(folder, "sample-cases.csv")
    prev = CaseFile(prev_path) if prev_path and last else None
    if prev is not None:
        len(prev)  # the whole last file checked, in order, before anything is written
    changes = lambda part="all": merge_diff(prev.items() if prev is not None else iter(()), new.items(), part)  # noqa: E731
    counts: dict[str, int] = {}
    day_note, day_failed = "", False
    if dry_run:
        for kind, _ in changes():
            counts[kind] = counts.get(kind, 0) + 1
    else:
        ensure_events(db)
        # One transaction a request: each case committed alone ran about 150 a second on the server, so the first full
        # load (1.47 million cases) stopped at its 30 minutes with 275,000 written (Nov 26 2026); in one, about 5,000 a second.
        drawn: list = [None]
        moved: set = set()
        stopped = None

        def write(part: str, last_drawn: list | None, written: set | None = None) -> str | None:
            """One part of the changes, inside the load's budget; None when all of it was written, else why it stopped."""
            stmts = Drained(merge_statements(changes(part), counts, last_drawn, written))
            why = run_guarded(db, stmts, started, per_request=500, budget_s=CASES_BUDGET_S, pause_s=CASES_PAUSE_S)
            return None if stmts.done else why

        if prev is not None:
            # The changed and gone cases first (tens of thousands a night), then the day's moves by block, which the
            # block alerts read, then the cases seen for the first time, and only then those whose checked day alone
            # moved (Dec 7 2026: the day's moves waited for a whole load, none finished from Dec 1, and the block alerts
            # sent nothing; Dec 27 2026: new cases counted as moves, and the changed ones waited behind two million).
            stopped = write("moves", None, moved)
            if not stopped:
                try:
                    from lib_days import today_et

                    day_note = f", {write_day_moves(db, today_et().isoformat()):,} moves in the day's block list"
                except Exception as exc:  # noqa: BLE001 - the cases go on; the run ends red, naming why
                    day_failed = True
                    day_note = f"; the day's moves by block failed: {type(exc).__name__}: {str(exc)[:120]}"
        if not stopped and prev is not None:
            stopped = write("new", None, moved)
        if not stopped:
            stopped = write("rest" if prev is not None else "all", drawn)
        if stopped:
            # The figures go in (every page reads them); the table resumes the next night from where this one stopped.
            store_figures(db, folder, figures, new, made)
            if drawn[0] is not None or moved:
                os.makedirs(os.path.join(folder, LOADED), exist_ok=True)
                kept = rebase_cases(prev_path, cases, drawn[0] if drawn[0] is not None else "", moved,
                                    out_path=os.path.join(folder, LOADED, "sample-cases.csv.gz"))
            else:
                kept = None
            done = (f"{counts.get('put', 0):,} written, {counts.get('delete', 0):,} deleted, {counts.get('move', 0):,} "
                    f"moves")
            note = (f"{figures['as_of']}: stopped, {stopped}, after {done}; the next load resumes from there"
                    + (f" ({kept:,} cases in its file)" if kept is not None else "") + day_note)
            print(note)
            record_run(db, SCRIPT, status="failed" if day_failed else "ok", rows_written=sum(counts.values()),
                       note=note[:500], started_at=started)
            return 1 if day_failed else 0
    upserts, deletes, events = counts.get("put", 0), counts.get("delete", 0), counts.get("move", 0)
    print(f"{figures['as_of']}: {len(new):,} cases, {upserts:,} {'to write' if dry_run else 'written'}, "
          f"{deletes:,} {'to delete' if dry_run else 'deleted'}, {events:,} moves")
    if dry_run:
        return 0
    store_figures(db, folder, figures, new, made)
    write_doc(db, "uscis_sample_load", {"as_of": figures["as_of"], "cases": len(new), "loaded_at": int(time.time() * 1000)})
    keep_loaded(cases, folder, "sample-cases.csv")
    note = f"{figures['as_of']}: {len(new):,} cases, {upserts:,} written, {deletes:,} deleted, {events:,} moves"
    status = "failed" if day_failed else "ok"
    if day_note:  # counted after the first pass (a load with a file to diff against)
        note += day_note
    else:
        try:
            from lib_days import today_et

            note += f", {write_day_moves(db, today_et().isoformat()):,} moves in the day's block list"
        except Exception as exc:  # noqa: BLE001 - the cases are in; the run still ends red, naming why
            status = "failed"
            note += f"; the day's moves by block failed: {type(exc).__name__}: {str(exc)[:120]}"
    landed = record_run(db, SCRIPT, status=status, rows_written=upserts + deletes + events, note=note,
                        started_at=started)
    return 0 if landed and status == "ok" else 1


CASES_PAGE = 20_000


def table_cases(db, page: int | None = None):
    """The cases table's rows as (receipt, row) in the file's shape and order, a page at a time along the key. Each page
    comes as one string, five times as fast as a page of cells (Dec 26 2026: 105,000 rows a second against 22,000)."""
    from lib_db import query_rows
    size, last = page or CASES_PAGE, ""
    line = " || char(31) || ".join(f"coalesce({c}, '')" for c in CASE_FIELDS)
    while True:
        got = query_rows(db, f"SELECT group_concat(line, char(30)) FROM (SELECT {line} AS line FROM uscis_sample_cases "
                             f"WHERE receipt > ? ORDER BY receipt LIMIT ?)", [last, size])
        lines = got[0][0].split("\x1e") if got and got[0][0] else []
        for text in lines:
            row = Case(text.split("\x1f"))
            if len(row) != len(CASE_FIELDS) or row["receipt"] <= last:
                raise SampleError("the cases table's page came back out of order or cut")
            last = row["receipt"]
            yield last, row
        if len(lines) < size:
            return


def base_from_table(folder: str, budget_s: float | None = None) -> int:
    """Make the file the next load diffs against from what the table really holds, so whatever an earlier load missed is
    written by the next one. It only reads the table, and the kept file is replaced once the new one is whole: past
    `budget_s`, or with far fewer cases than the last load, the old one stays.

    A typed number's answer goes straight into the table in the day with no move recorded (load_typed), and the night's
    load records it from its own files. So a typed row takes the kept file's reading, where it has one."""
    from lib_db import Database, read_doc, record_run

    started, run = time.time(), f"{SCRIPT}:base"
    db = Database()
    kept_path = kept_copy(folder, "sample-cases.csv")
    kept = iter_cases(kept_path) if kept_path else iter(())
    old = next(kept, None)
    os.makedirs(os.path.join(folder, LOADED), exist_ok=True)
    out = os.path.join(folder, LOADED, "sample-cases.csv.gz")
    tmp = out + ".table"
    counts = {"cases": 0, "other": 0, "missing": 0, "extra": 0}
    problem = None
    try:
        with gzip.open(tmp, "wt", newline="", encoding="utf-8", compresslevel=KEPT_LEVEL) as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(CASE_FIELDS)
            for receipt, row in table_cases(db):
                while old is not None and old[0] < receipt:
                    counts["missing"] += 1      # the kept file says it was written, and the table hasn't got it
                    old = next(kept, None)
                if old is not None and old[0] == receipt:
                    if row["kind"] in TYPED_KINDS:
                        row = old[1]
                    elif old[1]["status"] != row["status"]:
                        counts["other"] += 1
                    old = next(kept, None)
                else:
                    counts["extra"] += 1
                w.writerow(row)
                counts["cases"] += 1
                if budget_s and counts["cases"] % CASES_PAGE == 0 and time.time() - started > budget_s:
                    problem = f"its time ran out after {counts['cases']:,} cases"
                    break
        while problem is None and old is not None:
            counts["missing"] += 1
            old = next(kept, None)
        last = read_doc(db, "uscis_sample_load")
        if problem is None and last and counts["cases"] < SHRINK_FLOOR * int(last.get("cases") or 0):
            problem = f"the table gave {counts['cases']:,} cases against the last load's {last['cases']:,}"
        if problem is None:
            os.replace(tmp, out)
            if kept_path and kept_path != out and os.path.exists(kept_path):
                os.remove(kept_path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    note = (f"{counts['cases']:,} cases read from the table; the kept file had {counts['missing']:,} the table lacks and "
            f"{counts['other']:,} at another status, {counts['extra']:,} it lacked itself"
            + (f"; {problem}, so the kept file stays" if problem else "; the next load writes them"))
    print(note)
    landed = record_run(db, run, status="failed" if problem else "ok", rows_written=0, note=note[:500], started_at=started)
    return 0 if landed and not problem else 1


# "priority": the numbers of a block someone asked us to check, so a walked block's cases reach its list in minutes,
# not with the next night's load (Dec 14 2026).
TYPED_KINDS = frozenset({"typed", "around", "priority"})


def load_typed(folder: str) -> int:
    """The typed numbers' answers, minutes after the sample reads them (Nov 29 2026; until then a typed number waited
    for the morning's load). typed-cases.csv, sent by the sample as it reads, holds only numbers typed into the lookup
    and the numbers around them whose newest answer changed. Each row is put in place; nothing is deleted and no move is
    recorded, so the night's load still does both from its own files. Any row of another kind refuses the file."""
    from lib_db import Database, record_run, run_stmts

    started = time.time()
    path = os.path.join(folder, "typed-cases.csv")
    if not os.path.exists(path):
        print("no typed-cases.csv; nothing to do")
        return 0
    rows = read_cases(path)
    other = sorted({r["kind"] for r in rows.values()} - TYPED_KINDS)
    db = Database()
    if other:
        record_run(db, f"{SCRIPT}:typed", status="failed", rows_written=0,
                   note=f"refused: rows of kind {other[:3]}, not typed or around", started_at=started)
        print(f"refused: rows of kind {other[:3]}", file=sys.stderr)
        return 1
    db.script(DDL)
    lib_receipt_changes.ensure(db)
    run_stmts(db, case_statements(list(rows.values()), [], []), per_request=500, one_commit=True)
    print(f"{len(rows):,} typed and nearby cases put in place")
    return 0 if record_run(db, f"{SCRIPT}:typed", status="ok", rows_written=len(rows),
                           note=f"{len(rows):,} typed and nearby cases", started_at=started) else 1


# ---- An asked block's figures in minutes (Dec 14 2026) ----
# The sample sends block-figures.json once an asked block's walk is over, or many more of its numbers were answered
# (until then the block waited for the morning's file): each block's entry as sample-figures.json's by_block holds it
# (the sample's own estimate, its numbers checked and received days), with the day and the time it was made. Each block's
# estimate row and its card's counts are put in place, the card counted from the block's cases in uscis_sample_cases
# (block_mix, as a full load counts it from its file), which the typed lane fills in minutes. No other block, document
# or move is touched. written.json, beside the file, names what was written for the pages' refresh and the block update
# (sample_pages.py, block_update.py --blocks); loaded/blocks-recent.json keeps each block's newest entry, put back
# after a full load whose export read the block before its walk was over (--after-load).
BLOCKS_FILE = "block-figures.json"
BLOCKS_WRITTEN = "written.json"
BLOCKS_RECENT = "blocks-recent.json"
BLOCKS_MAX = 50
BLOCKS_KEEP_DAYS = 2
# A block's card counts its cases from the table, its figures from the sample's own reading. With fewer cases in the table
# than this share of the figures' count, its walk's numbers haven't reached the table yet, and the card would say every
# number was checked over the few cases a draw found: the block waits for them.
BLOCK_CASES_FLOOR = 0.9
ONLINE_BLOCK = re.compile(r"^IOE[0-9]{5}$")
BLOCK_COUNTS = ("_checked", "_skipped", "_draws")
BLOCK_DAYS = ("_received_from", "_received_to")


def _number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _entry_ok(entry) -> bool:
    """A block's entry shaped as the sample's estimate makes it: its counts, its walked share, its received days and a
    figure per form (cases counted, and each group's figures)."""
    if not isinstance(entry, dict) or not isinstance(entry.get("_checked"), int):
        return False
    for k, v in entry.items():
        if k in BLOCK_COUNTS:
            ok = isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 100_000
        elif k == "_walked_share":
            ok = _number(v) and 0 <= v <= 1.000001
        elif k in BLOCK_DAYS:
            ok = isinstance(v, str) and bool(DAY.match(v))
        elif k.startswith("_") or len(k) > 40:
            ok = False
        else:
            groups = v.get("groups") if isinstance(v, dict) else None
            ok = (isinstance(v.get("counted") if isinstance(v, dict) else None, int) and v["counted"] >= 0
                  and isinstance(groups, dict)
                  and all(isinstance(g, dict) and all(x is None or _number(x) for x in g.values()) for g in groups.values()))
        if not ok:
            return False
    return True


def check_blocks(bundle, *, last_as_of: str | None) -> list[str]:
    """The blocks whose own figures can't be right (not shaped as the estimate makes them, or more numbers checked than
    a block has), to be set aside while the rest load: one refused every block in its file for half an hour (Dec 31
    2026). Raises SampleError for a file the site mustn't show at all: no day or time made, no blocks or too many, a name
    that isn't an online block, any receipt number, a day older than the last full load's, or not one block to load."""
    if not isinstance(bundle, dict) or not isinstance(bundle.get("as_of"), str) or not DAY.match(bundle["as_of"]):
        raise SampleError(f"{BLOCKS_FILE} names no day")
    try:
        made = dt.datetime.fromisoformat(str(bundle.get("made_at")))
    except ValueError:
        made = None
    if made is None or made.tzinfo is None:
        raise SampleError(f"{BLOCKS_FILE} says no time it was made")
    by = bundle.get("by_block")
    if not isinstance(by, dict) or not 0 < len(by) <= BLOCKS_MAX:
        raise SampleError(f"{BLOCKS_FILE} holds no blocks, or more than {BLOCKS_MAX}")
    if ANY_RECEIPT.search(json.dumps(bundle)):
        raise SampleError(f"{BLOCKS_FILE} holds a receipt number; only a number's own lookup may show one")
    for block in by:
        if not ONLINE_BLOCK.match(str(block)):
            raise SampleError(f"{BLOCKS_FILE} names {str(block)[:12]!r}, not an online block")
    if last_as_of and bundle["as_of"] < last_as_of:
        raise SampleError(f"the blocks are for {bundle['as_of']}, older than the last load's {last_as_of} (out of order)")
    odd = sorted(b for b, entry in by.items() if not _entry_ok(entry))
    if len(odd) == len(by):
        raise SampleError(f"{', '.join(odd)}: figures not shaped as the sample's estimate makes them")
    return odd


def _counted(entry: dict) -> int:
    return sum(int(v.get("counted") or 0) for k, v in entry.items() if not k.startswith("_") and isinstance(v, dict))


def _mix_total(mix: dict | None) -> int:
    return sum(int(n) for rows in (mix or {}).values() for _g, _s, n in rows)


# A read of every case in a day's blocks in one statement passed libSQL's response limit (Dec 18 2026: 1,257 blocks,
# RESPONSE_TOO_LARGE), so block reads go in batches.
BLOCK_READ_BATCH = 40


def _block_batches(blocks: list[str]) -> list[list[str]]:
    return [blocks[i:i + BLOCK_READ_BATCH] for i in range(0, len(blocks), BLOCK_READ_BATCH)]


def _stored_rows(db, kind: str, blocks: list[str]) -> dict[str, dict]:
    from lib_db import query_rows

    out: dict[str, dict] = {}
    for part in _block_batches(blocks):
        got = query_rows(db, f"SELECT block, json FROM uscis_sample_block_rows WHERE kind = ? AND block IN "
                             f"({', '.join('?' * len(part))})", [kind, *part])
        out.update({str(b): json.loads(str(j)) for b, j in got})
    return out


def table_mix(db, blocks: list[str]) -> dict[str, dict[str, list[list]]]:
    """block_mix over the blocks' cases as the table holds them now: the night's load and the typed lane's rows since."""
    from lib_db import query_rows

    cases: dict[str, dict] = {}
    for part in _block_batches(blocks):
        got = query_rows(db, f"SELECT receipt, form, grp, status FROM uscis_sample_cases WHERE block IN "
                             f"({', '.join('?' * len(part))})", list(part))
        cases.update({str(r): {"form": f or "", "grp": str(g), "status": str(s)} for r, f, g, s in got})
    return block_mix(cases) if cases else {}


def put_blocks(db, entries: dict[str, dict], as_of: dict[str, str], after_load: bool) -> tuple[dict, dict, list[str]]:
    """Each block's estimate row and its card's counts, where they're newer than what's stored: the estimate when more
    of the block's numbers are checked (as many, from the sample's own file; a full load's reading wins a tie after it),
    the card when it has more cases than the stored card (always with a new estimate, unless the table lacks the walk's
    cases, BLOCK_CASES_FLOOR). Returns (estimates written, cards written, blocks held for their cases)."""
    blocks = sorted(entries)
    stored = _stored_rows(db, "online", blocks)
    stored_mix = _stored_rows(db, "mix", blocks)
    mix = table_mix(db, blocks)
    online: dict[str, dict] = {}
    cards: dict[str, dict] = {}
    held: list[str] = []
    for b in blocks:
        e, have = entries[b], stored.get(b) or {}
        newer = int(e.get("_checked") or 0) - int(have.get("_checked") or 0)
        cases = _mix_total(mix.get(b))
        if b not in stored or newer > 0 or (newer == 0 and not after_load):
            if cases < BLOCK_CASES_FLOOR * _counted(e):
                held.append(b)
                continue
            online[b] = e
            if mix.get(b):
                cards[b] = mix[b]
        elif mix.get(b) and cases > _mix_total(stored_mix.get(b)):
            cards[b] = mix[b]
    for day in sorted({as_of[b] for b in [*online, *cards]}):
        write_block_rows(db, day, {"online": {b: e for b, e in online.items() if as_of[b] == day},
                                   "mix": {b: m for b, m in cards.items() if as_of[b] == day}}, prune=False)
    return online, cards, held


def _keep_recent(path: str, bundle: dict, written: dict[str, dict]) -> None:
    """Each block's newest entry written, for --after-load, the ones older than BLOCKS_KEEP_DAYS dropped."""
    try:
        with open(path, encoding="utf-8") as f:
            recent = json.load(f)
    except (OSError, ValueError):
        recent = {}
    for b, e in written.items():
        recent[b] = {"as_of": bundle["as_of"], "made_at": bundle["made_at"], "entry": e}
    floor = (dt.date.fromisoformat(bundle["as_of"]) - dt.timedelta(days=BLOCKS_KEEP_DAYS)).isoformat()
    recent = {b: r for b, r in recent.items() if isinstance(r, dict) and str(r.get("as_of")) >= floor}
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(recent, f, separators=(",", ":"))
    os.replace(path + ".tmp", path)


def load_blocks(folder: str, after_load: bool = False) -> int:
    """block-figures.json's blocks put in place (put_blocks), written.json naming them for the pages and the block
    update. --after-load: loaded/blocks-recent.json's blocks put back where a full load just wrote an older reading,
    with nothing named (the full load refreshes every page and tells Convex itself). A refused file changes nothing and
    exits 1; a block held for its cases, or set aside for its own figures, is named in a failed run row, the rest written."""
    from lib_db import Database, note_pages_changed, read_doc, record_run

    started = time.time()
    db = Database()
    recent_path = os.path.join(folder, LOADED, BLOCKS_RECENT)
    written_path = os.path.join(folder, BLOCKS_WRITTEN)
    last = read_doc(db, "uscis_sample") or {}
    odd: list[str] = []
    if after_load:
        try:
            with open(recent_path, encoding="utf-8") as f:
                recent = json.load(f)
        except (OSError, ValueError):
            print("no asked blocks kept; nothing to put back")
            return 0
        floor = str(last.get("as_of") or "")
        floor = (dt.date.fromisoformat(floor) - dt.timedelta(days=BLOCKS_KEEP_DAYS)).isoformat() if DAY.match(floor) else ""
        entries = {b: r["entry"] for b, r in recent.items() if ONLINE_BLOCK.match(b) and isinstance(r, dict)
                   and _entry_ok(r.get("entry")) and str(r.get("as_of")) >= floor}
        days = {b: str(recent[b]["as_of"]) for b in entries}
        bundle = None
    else:
        path = os.path.join(folder, BLOCKS_FILE)
        if not os.path.exists(path):
            print(f"no {BLOCKS_FILE}; nothing to do")
            return 0
        try:
            with open(path, encoding="utf-8") as f:
                bundle = json.load(f)
            odd = check_blocks(bundle, last_as_of=str(last.get("as_of") or "") or None)
        except (SampleError, ValueError) as exc:
            record_run(db, f"{SCRIPT}:blocks", status="failed", rows_written=0, note=f"refused: {exc}"[:500],
                       started_at=started)
            print(f"refused: {exc}", file=sys.stderr)
            return 1
        entries = {b: e for b, e in bundle["by_block"].items() if b not in odd}
        days = {b: bundle["as_of"] for b in entries}
    if not entries:
        print("no asked blocks to put back")
        return 0
    db.execute(BLOCK_ROWS_DDL)
    db.script(DDL)
    online, cards, held = put_blocks(db, entries, days, after_load)
    if bundle is not None:
        if os.path.exists(written_path):
            os.remove(written_path)
        if online:
            mix_totals = {b: _mix_total(m) for b, m in cards.items()}
            with open(written_path + ".tmp", "w", encoding="utf-8") as f:
                json.dump({"as_of": bundle["as_of"], "made_at": bundle["made_at"], "by_block": online,
                           "totals": mix_totals}, f, separators=(",", ":"))
            os.replace(written_path + ".tmp", written_path)
            _keep_recent(recent_path, bundle, online)
    note = (f"{'after a full load: ' if after_load else ''}{len(online)} block estimates and {len(cards)} cards written"
            + (f" ({', '.join(sorted(online))})" if online else "")
            + (f"; held for their cases, not yet in the table: {', '.join(held)}" if held else "")
            + (f"; set aside, figures not shaped as the sample's estimate makes them: {', '.join(odd)}" if odd else ""))
    print(note)
    if online or cards:
        note_pages_changed(f"{len(online)} block estimates put back" if after_load else f"{len(online)} asked blocks")
    landed = record_run(db, f"{SCRIPT}:blocks", status="failed" if held or odd else "ok", rows_written=len(online) + len(cards),
                        note=note[:500], started_at=started)
    return 0 if landed else 1


# ---- Each receipt's history, and how long each step takes (plan N27 E, Nov 29 2026) ----
# sample-history.csv, prepared off this server with the other files: one row a status a receipt held, in receipt order and then the day the sample first
# saw it. usc_on is the day USCIS's own words give for that status ("On November 3, 2026, we received ..."), empty when
# they give none; office is the office or center the words name, empty when they name none. A status that comes back is
# a new row. It holds every receipt the sample has checked more than once, and every receipt whose received day it knows.
HISTORY_FIELDS = ("receipt", "form", "status", "grp", "usc_on", "first_seen", "last_seen", "office")
HISTORY_FROM = "2026-11-25"  # the day the sample began looking again each week at every pending case it had read
HISTORY_DDL = [
    """CREATE TABLE IF NOT EXISTS uscis_sample_history (
        receipt TEXT NOT NULL, first_seen TEXT NOT NULL, status TEXT NOT NULL, form TEXT, grp TEXT NOT NULL,
        usc_on TEXT, last_seen TEXT NOT NULL, office TEXT, PRIMARY KEY (receipt, first_seen, status))""",
]
OFFICE = re.compile(r"^[A-Za-z .,'&()-]{0,80}$")


def iter_history(path: str, checked: bool = False):
    """Each history row as ((receipt, first_seen, status), row), checked, in order and one a key; raises SampleError.
    `checked`: a kept copy of a file a load has already checked whole, so its rows are only read."""
    return _one_a_key(_history_rows(path, checked))


def _one_a_key(keyed):
    """Rows of one receipt, day and status joined into one, with the newest day USCIS's words give. USCIS can date a
    status again within the day it posts it ("produced" on December 30, then on December 31): five such receipts among
    37.9 million rows had the whole file refused (Jan 1 2027)."""
    held = None
    for key, row in keyed:
        if held is not None and held[0] == key:
            newest = max(held[1], row, key=lambda r: r[4])
            held = (key, (*newest[:6], max(held[1][6], row[6]), newest[7]))
            continue
        if held is not None:
            yield held
        held = (key, row)
    if held is not None:
        yield held


def _history_rows(path: str, checked: bool):
    with open_csv(path) as f:
        reader = csv.reader(f)
        head = tuple(next(reader, ()))
        if head != HISTORY_FIELDS:
            raise SampleError(f"sample-history.csv has the columns {list(head)}, not {list(HISTORY_FIELDS)}")
        if checked:
            for cells in reader:
                yield (cells[0], cells[5], cells[2]), tuple(cells)
            return
        before: tuple = ()
        for i, cells in enumerate(reader, start=2):
            if len(cells) != len(HISTORY_FIELDS):
                raise SampleError(f"history line {i}: {len(cells)} columns, not {len(HISTORY_FIELDS)}")
            receipt, form, status, grp, usc_on, first, last, office = cells
            if not RECEIPT.match(receipt or ""):
                raise SampleError(f"history line {i}: a malformed receipt")
            if grp not in GROUPS:
                raise SampleError(f"history line {i}: the group '{grp}' isn't one the site knows")
            if not (DAY.match(first or "") and DAY.match(last or "") and (usc_on == "" or DAY.match(usc_on))):
                raise SampleError(f"history line {i}: a day that isn't YYYY-MM-DD")
            if last < first:
                raise SampleError(f"history line {i}: last seen before first seen")
            if not OFFICE.match(office or ""):
                raise SampleError(f"history line {i}: an office that isn't a name")
            key = (receipt, first, status)
            if key < before:
                raise SampleError(f"history line {i}: out of receipt and day order")
            before = key
            yield key, (receipt, form, status, grp, usc_on, first, last, office)


def _marking_last(items):
    """Each keyed history row with whether it's its receipt's last (newest) row in the stream."""
    it = iter(items)
    cur = next(it, None)
    while cur is not None:
        nxt = next(it, None)
        yield cur, nxt is None or nxt[0][0] != cur[0][0]
        cur = nxt


def merge_keyed(prev_items, new_items, settle_current: bool = False):
    """("put", row) for a new row, ("change", row) for a changed one and ("delete", key) for one gone, over two keyed
    streams in key order. With `settle_current`, a receipt's newest row whose only change is its last day is left as it
    is: every open case is seen again within two days, and the lookup takes that day from the cases table's checked day
    (getReceiptVisits). A row that is no longer the newest always gets its final last day."""
    prev_items, new_items = iter(prev_items), _marking_last(new_items)
    p, nm = next(prev_items, None), next(new_items, None)
    while p is not None or nm is not None:
        n, newest = nm if nm is not None else (None, False)
        if n is None or (p is not None and p[0] < n[0]):
            yield "delete", p[0]
            p = next(prev_items, None)
        elif p is None or n[0] < p[0]:
            yield "put", n[1]
            nm = next(new_items, None)
        else:
            if p[1] != n[1]:
                only_day = p[1][:6] == n[1][:6] and p[1][7:] == n[1][7:]
                if not (settle_current and newest and only_day):
                    yield "change", n[1]
            p, nm = next(prev_items, None), next(new_items, None)


def history_statements(changes, counts: dict):
    """The writes for merge_keyed's changes: a new row inserted, a changed one updated in place (an upsert touches the
    row alone where a REPLACE deletes and reinserts it and its index entry), a gone one deleted."""
    from lib_db import stmt
    put = ("INSERT OR REPLACE INTO uscis_sample_history (receipt, form, status, grp, usc_on, first_seen, last_seen, "
           "office) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    # A change is an upsert: updated where it sits, and still written when the table lacks it.
    change = (put.replace("INSERT OR REPLACE", "INSERT") + " ON CONFLICT(receipt, first_seen, status) DO UPDATE SET "
              "form = excluded.form, grp = excluded.grp, usc_on = excluded.usc_on, last_seen = excluded.last_seen, "
              "office = excluded.office")
    for kind, v in changes:
        counts[kind] = counts.get(kind, 0) + 1
        if kind == "put":
            r, form, status, grp, usc_on, first, last, office = v
            yield stmt(put, [r, form or None, status, grp, usc_on or None, first, last, office or None])
        elif kind == "change":
            r, form, status, grp, usc_on, first, last, office = v
            yield stmt(change, [r, form or None, status, grp, usc_on or None, first, last, office or None])
        else:
            yield stmt("DELETE FROM uscis_sample_history WHERE receipt = ? AND first_seen = ? AND status = ?", list(v))


# The history load's guard (Dec 2 2026: a first load writing 500 rows a request for 25 minutes stalled every other write
# until the watchdog restarted the database). It reads what the table holds as it goes, so a stopped load resumes and an
# unchanged row is never written; it pauses after each write request, tries a write every HISTORY_PROBE_EVERY requests
# and waits while one waits longer than HISTORY_PROBE_SLOW_S; it stops for the night when the database stays busy or its
# budget, inside the runner's 110 minutes, is spent.
# A page of 1,000 rows read in 0.35 s on the server and 20,000 in 1.64 s (Dec 2 2026, 4:20 AM): 10,000 keeps each read
# near a second, so no read holds the database long.
HISTORY_PAGE = 10_000
HISTORY_PROBE_EVERY = 20
HISTORY_PROBE_SLOW_S = 0.5
HISTORY_BACKOFF_S = 20
HISTORY_BUSY_TRIES = 6
CHUNK_PIECES = (1, 5, 25)  # a request the database timed out is sent again in this many parts
HISTORY_BUDGET_S = 100 * 60
# A pause after each write request: sustained writes make sqld compact its replication log without end, and then no
# other write takes the lock (Oct 3 2026, the LCA history loads; Dec 2 2026, this one). 0.2 s keeps the first load's
# remainder inside its budget; one that runs out stops cleanly and resumes the next night.
HISTORY_PAUSE_S = 0.2
_HISTORY_COLUMNS = "receipt, form, status, grp, usc_on, first_seen, last_seen, office"
# Written in the loaded folder by every whole history load; scripts/oracle/bin/permtracker-uscis runs the nightly
# history step only once it exists (the first load, every row, runs by hand: `permtracker-uscis uscis-history`).
HISTORY_STARTED = "history-started"
# A stopped history load's step times, kept beside the file they came from (by its size and time), so the next run on
# the same file goes straight to its writes (Dec 7 2026: a run spent its whole budget reading the file and working out
# every step time, then wrote 1,000 rows; each run on that file would have done the same). Removed by a whole load.
HISTORY_FIGURES = "history-figures.json"
# The file those figures were counted from, compressed beside them by the evening's count. A newer export lands at about
# 2:30 AM, between that count and the night's load, and reading it takes longer than the night's window (Dec 25 and 26
# 2026: two nights read the new file and wrote no row). The load then writes the file already counted; the newer one is
# counted that evening.
COUNTED_HISTORY = "counted-history.csv"


def table_history(db, page: int | None = None):
    """The history table's rows as ((receipt, first_seen, status), row) in the file's shape and key order, read a page at
    a time along the primary key, so a load diffs against what the table really holds."""
    from lib_db import query_rows
    size = page or HISTORY_PAGE
    order = "ORDER BY receipt, first_seen, status LIMIT ?"
    last: tuple | None = None
    while True:
        if last is None:
            rows = query_rows(db, f"SELECT {_HISTORY_COLUMNS} FROM uscis_sample_history {order}", [size])
        else:
            rows = query_rows(db, f"SELECT {_HISTORY_COLUMNS} FROM uscis_sample_history "
                                  f"WHERE (receipt, first_seen, status) > (?, ?, ?) {order}", [*last, size])
        for r in rows:
            receipt, form, status, grp, usc_on, first, seen, office = ("" if v is None else str(v) for v in r)
            yield (receipt, first, status), (receipt, form, status, grp, usc_on, first, seen, office)
        if len(rows) < size:
            return
        last = (str(rows[-1][0]), str(rows[-1][5]), str(rows[-1][2]))


def write_probe(db) -> float:
    """How long a write waited for the database: BEGIN IMMEDIATE then ROLLBACK, timed; inf when it failed."""
    from lib_db import stmt
    t = time.monotonic()
    try:
        res = db.pipeline([stmt("BEGIN IMMEDIATE"), stmt("ROLLBACK"), {"type": "close"}])
    except Exception:  # noqa: BLE001 - a write that can't be made is a busy database
        return float("inf")
    results = (res.get("results") or []) if isinstance(res, dict) else []
    return float("inf") if any(isinstance(r, dict) and r.get("type") == "error" for r in results) else time.monotonic() - t


class Drained:
    """A statement stream that notes when it has nothing left: run_guarded checks its budget before drawing the next
    request, so a budget spent just after the last request read as a stop (Dec 7 2026) though everything was written."""

    def __init__(self, items):
        self.items, self.done = items, False

    def __iter__(self):
        yield from self.items
        self.done = True


def write_chunk(db, chunk: list[dict]) -> None:
    """One request of a guarded load, in one transaction; when the database ends a transaction for taking too long
    (TRANSACTION_TIMEOUT rolls it back whole), the same statements again in smaller ones after a wait. Every statement
    here can be run twice. Dec 23 2026: one slow request beside the receipt index's build ended a night's load."""
    from lib_db import run_stmts
    for i, pieces in enumerate(CHUNK_PIECES):
        try:
            run_stmts(db, chunk, per_request=max(1, -(-len(chunk) // pieces)), one_commit=True)
            return
        except RuntimeError as exc:
            if "TRANSACTION_TIMEOUT" not in str(exc) or i == len(CHUNK_PIECES) - 1:
                raise
            print(f"  a request of {len(chunk)} took too long; the same again in {CHUNK_PIECES[i + 1]} parts", flush=True)
            time.sleep(HISTORY_BACKOFF_S)


def run_guarded(db, stmts, started: float, per_request: int = 500, budget_s: float | None = None,
                pause_s: float | None = None) -> str | None:
    """Write `stmts` a request at a time, each one transaction, minding the database (the guard above). None when all
    were written, else why the load stopped; the statements past that point are never drawn, so the last one drawn is
    the last one written."""
    it = iter(stmts)
    sent = 0
    while True:
        if time.time() - started > (HISTORY_BUDGET_S if budget_s is None else budget_s):
            return "its time budget ran out"
        if sent % HISTORY_PROBE_EVERY == 0:
            for _ in range(HISTORY_BUSY_TRIES):
                if write_probe(db) <= HISTORY_PROBE_SLOW_S:
                    break
                time.sleep(HISTORY_BACKOFF_S)
            else:
                return "the database stayed busy"
        chunk = list(islice(it, per_request))
        if not chunk:
            return None
        write_chunk(db, chunk)
        sent += 1
        time.sleep(HISTORY_PAUSE_S if pause_s is None else pause_s)


PETITION_ROWS = "petitions"
WAITS_KEY = "uscis_weekly_waits"
QUARTERS_SQL = "SELECT form, fy, quarter, approved, median_months FROM uscis_form_quarters"


def checked_numbers(folder: str) -> dict[str, int]:
    """{online block: numbers checked in it} from the newest figures file, or none when there's no file to read."""
    try:
        with open(os.path.join(folder, "sample-figures.json"), encoding="utf-8") as f:
            return {b: int(e.get("_checked") or 0) for b, e in json.load(f)["by_block"].items()}
    except (OSError, ValueError, KeyError):
        return {}


def weekly_waits(db, folder: str, waits, as_of: str, settled: dt.date | None) -> dict:
    """The weekly waits' document. Without USCIS's quarters or the blocks' counts no form can be tested, and without the
    cases file no day is known to be finished, so none is listed and the reason is said."""
    from lib_db import query_rows
    from lib_weekly_waits import official_quarters

    try:
        official = official_quarters(query_rows(db, QUARTERS_SQL))
    except Exception as exc:  # the load carries on: the last good document stays, and the run's note says why
        print(f"weekly waits: USCIS's quarters: {exc}", file=sys.stderr)
        official = {}
    checked = checked_numbers(folder)
    if not official or not checked or not settled:
        lacks = "USCIS's quarterly counts" if not official else "the blocks' checked numbers" if not checked else "the last finished day"
        return {"as_of": as_of, "forms": {}, "reason": f"{lacks} couldn't be read"}
    return waits.figures(as_of, official, checked, settled)


def write_weekly_waits(db, doc: dict) -> str:
    """Store the weekly waits, or keep the last good document when something couldn't be read (check_ingest_health.py
    ages it). Every form in or out is printed with why. Returns the run's words."""
    from lib_db import read_doc, write_doc
    from lib_weekly_waits import with_dropped

    if doc.get("reason"):
        return f"weekly waits kept as they were: {doc['reason']}"
    last = read_doc(db, WAITS_KEY)
    doc = with_dropped(doc, last)
    for form, f in doc["forms"].items():
        print(f"weekly waits in: {form}, {len(f['weeks'])} weeks from {f['from']}")
    for form, why in doc["withheld"].items():
        print(f"weekly waits out: {form}, {why}")
    write_doc(db, WAITS_KEY, doc)
    gone = [f for f in (last or {}).get("forms") or {} if f not in doc["forms"]]
    return f"weekly waits of {', '.join(doc['forms']) or 'no form'}" + (f", {', '.join(gone)} dropped out" if gone else "")


PACE_KEY = "uscis_form_pace"


def write_form_pace(db, doc: dict | None) -> str:
    """Store the forms USCIS has stopped, slowed or started approving again (scripts/lib_form_pace.py). Returns the run's
    words: each note, and each one held back with why. With no finished day known the last document stays, and the pages
    stop showing it within days."""
    from lib_db import write_doc

    if not doc:
        return "pace kept as it was: the last finished day couldn't be read"
    write_doc(db, PACE_KEY, {k: v for k, v in doc.items() if k != "past"})
    said = [f"{form} {'started again' if n['again'] else n['kind']} {n['again'] or n['since']}" for form, n in doc["forms"].items()]
    said += [f"{form} held back, {why}" for form, why in doc["held"].items()]
    if not doc["judged_to"]:
        return "pace: too few watched days yet"
    return f"pace to {doc['judged_to']}: {'; '.join(said) or 'every form near its usual'}"


FILED_KEY = "uscis_filed_months"


def filed_months(cases_path: str | None, filed, as_of: str) -> dict | None:
    """What became of each month's I-130s and I-129Fs (scripts/lib_filed_months.py), the I-130's months from the cases
    file given."""
    months = {row[0]: row[CASE_MONTH_AT] for row in rows_of_receipts(cases_path, filed.recent)} if cases_path and filed.recent else {}
    return filed.figures(as_of, months)


def write_filed_months(db, doc: dict | None) -> str:
    from lib_db import write_doc

    if not doc:
        return "filed months kept as they were: the last finished day couldn't be read"
    write_doc(db, FILED_KEY, doc)
    return f"{len(doc['forms']['I-129F']['months'])} filing months of the I-129F, {len(doc['forms']['I-130']['recent'])} of the I-130 decided lately"


def load_filed_months(folder: str, dry_run: bool = False) -> int:
    """What became of each filing month, from the last loaded files, by hand; the nightly history load writes it from
    then on."""
    from lib_db import Database
    from lib_filed_months import FiledMonths

    path = kept_copy(folder, "sample-history.csv")
    filed = FiledMonths(settled_day(kept_copy(folder, "sample-cases.csv")))
    if not path or not filed.settled:
        print("no loaded sample-history.csv and sample-cases.csv to read")
        return 1
    newest = ""
    for row in filed.watch(row for _, row in iter_history(path)):
        newest = max(newest, row[6])
    doc = filed_months(kept_copy(folder, "sample-cases.csv"), filed, newest)
    for row in doc["forms"]["I-129F"]["months"][:12]:
        print("I-129F", row, doc["forms"]["I-129F"]["recent"].get(row[0], [0, 0]))
    print("I-129F waits", doc["forms"]["I-129F"]["waits"])
    if not dry_run:
        print(write_filed_months(Database(), doc))
    return 0


LINES_KEY = "uscis_month_lines"


def month_line_figures(db, lines) -> dict | None:
    """How each filing month empties out (scripts/lib_month_lines.py), for the months that stand where the pages' own
    figures say they do."""
    from lib_db import read_doc

    return lines.figures((read_doc(db, "uscis_sample_months") or {}).get("by_month") or {})


def write_month_lines(db, doc: dict | None) -> str:
    from lib_db import write_doc

    if not doc or not doc["forms"]:
        return "month lines kept as they were: " + ("no month agrees with the pages' figures" if doc else "no finished week could be read")
    write_doc(db, LINES_KEY, doc)
    return f"month lines of {len(doc['forms'])} forms to {doc['weeks'][-1]}"


@contextlib.contextmanager
def month_lines(cases_path: str | None, settled: dt.date | None):
    """A MonthLines beside the cases file given, closed after the read."""
    from lib_month_lines import MonthLines

    with open_csv(cases_path) if cases_path else contextlib.nullcontext() as cases:
        yield MonthLines(cases, settled, decided_day)


def load_month_lines(folder: str, dry_run: bool = False) -> int:
    """How each filing month empties out, from the last loaded files, by hand; the nightly history load writes it from
    then on."""
    from lib_db import Database

    path, db = kept_copy(folder, "sample-history.csv"), Database()
    if not path:
        print("no loaded sample-history.csv to read")
        return 1
    cases = kept_copy(folder, "sample-cases.csv")
    with month_lines(cases, settled_day(cases)) as lines:
        for _ in lines.watch(row for _, row in iter_history(path)):
            pass
    doc = month_line_figures(db, lines)
    for form, rows in (doc or {"forms": {}})["forms"].items():
        print(form, len(rows), "months, the newest", rows[-1])
    if not dry_run:
        print(write_month_lines(db, doc))
    return 0 if doc else 1


def load_form_pace(folder: str, dry_run: bool = False) -> int:
    """The pace notes from the last loaded history file, by hand; the nightly history load writes them from then on."""
    from lib_db import Database
    from lib_form_pace import FormPace

    path = kept_copy(folder, "sample-history.csv")
    if not path:
        print("no loaded sample-history.csv to read")
        return 1
    newest, pace = "", FormPace(decided_day)
    for row in pace.watch(row for _, row in iter_history(path)):
        newest = max(newest, row[6])
    settled = settled_day(kept_copy(folder, "sample-cases.csv"))
    if not settled:
        print("no loaded sample-cases.csv to read the last finished day from")
        return 1
    doc = pace.figures(newest, settled)
    for form, runs in doc["past"].items():
        for run in runs:
            print(form, run)
    if not dry_run:
        print(write_form_pace(Database(), doc))
    return 0


def load_weekly_waits(folder: str, dry_run: bool = False) -> int:
    """The weekly waits from the last loaded history file, written by hand once: the nightly history load writes them
    from then on."""
    from lib_db import Database
    from lib_weekly_waits import WeeklyWaits

    path = kept_copy(folder, "sample-history.csv")
    if not path:
        print("no loaded sample-history.csv to read")
        return 1
    newest, waits, db = "", WeeklyWaits(), Database()
    for row in waits.watch(row for _, row in iter_history(path)):
        newest = max(newest, row[6])
    doc = weekly_waits(db, folder, waits, newest, settled_day(kept_copy(folder, "sample-cases.csv")))
    for form, f in doc["forms"].items():
        print(form, f["from"], f["weeks"][-1])
    if not dry_run:
        print(f"{newest}: {write_weekly_waits(db, doc)}")
    return 0 if doc["forms"] else 1


def load_petition_days(folder: str) -> int:
    """Each block's I-140 decisions by day from the last loaded history file, written by hand once: the nightly history
    load writes them from then on, and it reads a file only when it's a new one."""
    from lib_db import Database
    from lib_petition_days import PetitionDays

    path = kept_copy(folder, "sample-history.csv")
    if not path:
        print("no loaded sample-history.csv to read")
        return 1
    newest, filed = "", PetitionDays()
    for row in filed.watch(row for _, row in iter_history(path)):
        newest = max(newest, row[6])
    blocks = filed.figures()
    if not blocks:
        print("no block has enough I-140s; nothing written", file=sys.stderr)
        return 1
    write_block_rows(Database(), newest, {PETITION_ROWS: blocks})
    print(f"{newest}: {len(blocks):,} blocks' I-140 decisions by day")
    return 0


def dry_run_history(folder: str) -> int:
    """What comes next after each status and how often USCIS meets the premium clock, worked out from the folder's
    sample-history.csv (or the last loaded copy) and printed as counts per form; nothing is written."""
    import lib_next_statuses
    import lib_premium_clock
    from lib_step_times import history_from_rows

    path = os.path.join(folder, "sample-history.csv")
    path = path if os.path.exists(path) else kept_copy(folder, "sample-history.csv")
    if not path:
        print("no sample-history.csv yet; nothing to count")
        return 0
    newest = {"day": ""}

    def rows():
        for _, row in iter_history(path):
            newest["day"] = max(newest["day"], row[6])
            yield row

    nexts = lib_next_statuses.NextStatuses()
    clocks = lib_premium_clock.PremiumClocks(HISTORY_FROM)
    for h in history_from_rows(rows()):
        nexts.add(h)
        clocks.add(h)
    for line in lib_next_statuses.summary_lines(nexts.figures(newest["day"])):
        print(line)
    for line in lib_premium_clock.summary_lines(clocks.figures(newest["day"])):
        print(line)
    return 0


# Every figure counted from the history file, by its key in HISTORY_FIGURES, and how a refusal names it. A saved file
# from before one of these was counted is read again rather than taken without it.
HISTORY_COUNTED = {
    "figs": "the step figures hold", "next": "the next statuses hold", "premium": "the premium clocks hold",
    "rfe": "the request shares hold", "petitions": "the petitions' days hold", "waits": "the weekly waits hold",
    "pace": "the pace notes hold", "filed": "the filing months hold", "lines": "the month lines hold",
    "speed": "the premium days hold",
}


class Phases:
    """A line as each part of a run ends, with its minutes and the clock, so a slow night's log says where the time went.
    Flushed at once: a run killed by its limit loses whatever was still waiting to be printed (Dec 25 2026: 45 minutes
    and not one line)."""

    def __init__(self, name: str):
        self.name, self.at = name, time.monotonic()

    def done(self, what: str) -> None:
        from lib_days import ET

        now = time.monotonic()
        print(f"{self.name}: {what}, {(now - self.at) / 60:.1f} min, at {dt.datetime.now(ET):%-I:%M %p}", flush=True)
        self.at = now


def file_signature(path: str) -> str:
    return f"{os.path.getsize(path)}:{int(os.path.getmtime(path))}"


def saved_figures(figures_path: str, signature: str) -> dict | None:
    """The figures an earlier run counted from this same file, or None."""
    try:
        with open(figures_path, encoding="utf-8") as f:
            saved = json.load(f)
    except (OSError, ValueError):
        return None
    return saved if saved.get("signature") == signature and all(k in saved for k in HISTORY_COUNTED) else None


def counted_earlier(folder: str) -> tuple[str, dict] | None:
    """The file the evening's count read and what it counted, or None when either is missing or they don't belong
    together."""
    path = os.path.join(folder, LOADED, COUNTED_HISTORY + ".gz")
    try:
        with open(os.path.join(folder, LOADED, HISTORY_FIGURES), encoding="utf-8") as f:
            saved = json.load(f)
        whole = saved["copy"] == file_signature(path) and all(k in saved for k in HISTORY_COUNTED)
    except (OSError, ValueError, KeyError):
        return None
    return (path, saved) if whole else None


def save_figures(figures_path: str, signature: str, got: dict) -> None:
    os.makedirs(os.path.dirname(figures_path), exist_ok=True)
    with open(figures_path + ".tmp", "w", encoding="utf-8") as f:
        json.dump({**got, "signature": signature}, f)
    os.replace(figures_path + ".tmp", figures_path)


def cases_beside(folder: str) -> str | None:
    """The cases file sent with the history file, made in the same export; the last loaded one when there's none."""
    path = os.path.join(folder, "sample-cases.csv")
    return path if os.path.exists(path) else kept_copy(folder, "sample-cases.csv")


def count_history(db, folder: str, path: str) -> dict:
    """Everything counted from the history file, in one read of it. It writes nothing."""
    import lib_filed_months
    import lib_form_pace
    import lib_next_statuses
    import lib_petition_days
    import lib_premium_clock
    import lib_premium_speed
    import lib_rfe_share
    import lib_step_times
    import lib_weekly_waits

    cases = cases_beside(folder)
    settled = settled_day(cases)
    seen = {"count": 0, "as_of": ""}

    def counted():
        for _, row in iter_history(path):
            seen["count"] += 1
            if row[6] > seen["as_of"]:
                seen["as_of"] = row[6]
            yield row

    nexts = lib_next_statuses.NextStatuses()
    clocks = lib_premium_clock.PremiumClocks(HISTORY_FROM)
    rfes = lib_rfe_share.RfeShares()
    filed = lib_petition_days.PetitionDays()
    quick = lib_premium_speed.PremiumSpeed(settled)
    waited = lib_weekly_waits.WeeklyWaits(also=quick.add)
    paced = lib_form_pace.FormPace(decided_day)
    by_month = lib_filed_months.FiledMonths(settled)
    with month_lines(cases, settled) as lines:
        read = rfes.watch(filed.watch(waited.watch(paced.watch(by_month.watch(lines.watch(counted()))))))
        histories = clocks.watch(nexts.watch(lib_step_times.history_from_rows(read)))
        figs = lib_step_times.step_figures(histories, as_of=lambda: seen["as_of"], since=HISTORY_FROM)
    as_of = seen["as_of"]
    return {
        "count": seen["count"], "as_of": as_of, "figs": figs, "next": nexts.figures(as_of),
        "premium": clocks.figures(as_of), "rfe": rfes.figures(as_of), "petitions": filed.figures(),
        "waits": weekly_waits(db, folder, waited, as_of, settled),
        "pace": paced.figures(as_of, settled) if settled else None,
        "filed": filed_months(cases, by_month, as_of), "lines": month_line_figures(db, lines),
        "speed": quick.figures(as_of),
    }


def load_history(folder: str, budget_s: float | None = None, count_only: bool = False) -> int:
    """Load sample-history.csv: what differs from the table into uscis_sample_history (the guard above: a stopped load
    resumes), then the step times worked out from every history (scripts/lib_step_times.py) into perm_docs
    'uscis_sample_steps', what usually comes next after each status (scripts/lib_next_statuses.py) into
    'uscis_sample_next', how often USCIS meets the premium clock (scripts/lib_premium_clock.py) into
    'uscis_sample_premium', and the share of open cases that showed a request for evidence (scripts/lib_rfe_share.py)
    into 'uscis_sample_rfe', and each block's I-140 decisions by day (scripts/lib_petition_days.py) into its own row
    (kind 'petitions'), and how long each week's approvals had waited (scripts/lib_weekly_waits.py) into
    'uscis_weekly_waits', and the forms that stopped or slowed (scripts/lib_form_pace.py) into 'uscis_form_pace', and what became of
    each month's I-130s and I-129Fs (scripts/lib_filed_months.py) into 'uscis_filed_months', and how each filing month
    empties out week by week (scripts/lib_month_lines.py) into 'uscis_month_lines', and how many business days premium
    I-140s take (scripts/lib_premium_speed.py) into 'uscis_premium_speed', all from
    the same read of the file. The whole file is checked
    first; a file under 95% of the last load's rows, or figures holding a receipt number, are refused. No file yet (none
    arrives before its export is built) is nothing to do, and neither is the file the last whole load already loaded
    (compared byte for byte with its copy, before any read of the rows). `budget_s` (the command's --budget-min) stops
    the writes cleanly within the caller's own limit; HISTORY_BUDGET_S otherwise. `count_only` (the command's
    --count-only) reads the file, stores what's counted from it and leaves the table to the night's load, which then
    starts at its writes."""
    from lib_db import Database, read_doc, record_run, write_doc
    import lib_premium_speed

    run = f"{SCRIPT}:history-count" if count_only else f"{SCRIPT}:history"
    started, phase = time.time(), Phases("history")
    path = os.path.join(folder, "sample-history.csv")
    if not os.path.exists(path):
        print("no sample-history.csv yet; nothing to do")
        return 0
    db = Database()
    loaded_copy = kept_copy(folder, "sample-history.csv")
    if loaded_copy and same_as_kept(path, loaded_copy):
        note = "the same file as the last whole load, already loaded; nothing to do"
        print(note)
        return 0 if record_run(db, run, status="ok", rows_written=0, note=note, started_at=started) else 1
    try:
        # One read of the file for its checks, its count, its newest day and the step times (Dec 7 2026: three reads
        # of a 2 GB file were most of the step's time), or none when an earlier run on this same file saved them; the
        # shrink is refused before anything is written all the same.
        figures_path = os.path.join(folder, LOADED, HISTORY_FIGURES)
        signature = file_signature(path)
        got = saved_figures(figures_path, signature)
        earlier = counted_earlier(folder) if got is None and not count_only else None
        if earlier:
            path, got = earlier
            signature = got["signature"]
            print("a newer file came after the evening's count: the counted one is written, and tonight's is counted this evening", flush=True)
        if got is None:
            got = count_history(db, folder, path)
            phase.done("the file read and its figures counted")
            print(lib_premium_speed.summary_line(got["speed"]), flush=True)
            if file_signature(path) != signature:
                # A newer export replaced the file while it was read: its figures belong to neither.
                note = "the file was replaced while it was read; the next run counts the new one"
                print(note)
                return 0 if record_run(db, run, status="ok", rows_written=0, note=note, started_at=started) else 1
        else:
            print("the figures an earlier run counted from this same file", flush=True)
        figs, nxt, count, as_of = got["figs"], got["next"], int(got["count"]), str(got["as_of"])
        last = read_doc(db, "uscis_sample_history_load")
        if last and count < SHRINK_FLOOR * int(last.get("rows") or 0):
            raise SampleError(f"{count:,} history rows against the last load's {last.get('rows'):,}: a shrink past 5%")
        for key, what in HISTORY_COUNTED.items():
            if ANY_RECEIPT.search(json.dumps(got[key])):
                raise SampleError(f"{what} a receipt number")
        # Saved the moment they're counted and checked, so a run cut short after this never reads the file again.
        save_figures(figures_path, signature, got)
    except SampleError as exc:
        record_run(db, run, status="failed", rows_written=0, note=f"refused: {exc}"[:500], started_at=started)
        print(f"refused: {exc}", file=sys.stderr)
        return 1
    # What's counted from the file itself, never from the table, is stored before the table's writes, so a night the
    # writes run out of time, or are killed, still has it (Dec 25 2026: a killed run left every one of these a day old).
    if not got.get("stored"):
        write_doc(db, "uscis_sample_steps", figs)
        write_doc(db, "uscis_sample_next", nxt)
        write_doc(db, "uscis_sample_premium", got["premium"])
        write_doc(db, "uscis_sample_rfe", got["rfe"])
        # With no finished day nothing was counted: the last good document stays, and check_ingest_health.py ages it.
        if got["speed"]["weeks"]:
            write_doc(db, "uscis_premium_speed", got["speed"])
        write_block_rows(db, as_of, {PETITION_ROWS: got["petitions"]})
        got["stored"] = (f"{write_weekly_waits(db, got['waits'])}, {write_form_pace(db, got['pace'])}, "
                         f"{write_filed_months(db, got['filed'])}, {write_month_lines(db, got['lines'])}")
        save_figures(figures_path, signature, got)
        phase.done("the figures stored")
    waits_note = got["stored"]
    if count_only:
        # After everything is stored, so a copy that can't be made costs the night's load a read and nothing else.
        copy = keep_loaded(path, folder, COUNTED_HISTORY)
        if file_signature(path) == signature:
            save_figures(figures_path, signature, {**got, "copy": file_signature(copy)})
        else:
            os.remove(copy)
        phase.done("the counted file kept for the night's load")
        note = f"{as_of}: {count:,} history rows counted, {waits_note}; the night's load writes the rows"
        print(note)
        return 0 if record_run(db, run, status="ok", rows_written=0, note=note[:500], started_at=started) else 1
    db.script(HISTORY_DDL)
    lib_receipt_changes.ensure(db)
    # The day's load diffs against the last whole load's file, a local read. With none (the first load, or one that
    # stopped) it diffs against the table. The file is set aside while this load writes and replaced only once the load
    # is whole, so a load that stops leaves no file, and the next one reads the table rather than a file it outran.
    for name in ("sample-history.csv.gz", "sample-history.csv"):
        kept_path = os.path.join(folder, LOADED, name)
        if os.path.exists(kept_path + ".prev") and not os.path.exists(kept_path):
            os.remove(kept_path + ".prev")
    prev_path = kept_copy(folder, "sample-history.csv")
    held = prev_path + ".prev" if prev_path else None
    if prev_path and held and last:
        os.replace(prev_path, held)
        prev = iter_history(held, checked=True)
    else:
        prev = table_history(db)
    counts: dict[str, int] = {}
    writing = file_signature(path)
    changes = merge_keyed(prev, iter_history(path), settle_current=True)
    stmts = Drained(history_statements(changes, counts))
    stopped = run_guarded(db, stmts, started, budget_s=budget_s)
    stopped = None if stmts.done else stopped
    phase.done(f"{sum(counts.values()):,} changed rows written")
    if not stopped and file_signature(path) != writing:
        stopped = "a newer file replaced this one while it was written"
    if stopped:
        done = (f"{counts.get('put', 0):,} written, {counts.get('change', 0):,} updated, {counts.get('delete', 0):,} "
                f"deleted")
        note = f"{as_of}: stopped, {stopped}, after {done}; the next load resumes from what the table holds; {waits_note}"
        record_run(db, f"{SCRIPT}:history", status="ok", rows_written=sum(counts.values()), note=note[:500],
                   started_at=started)
        print(note)
        return 0
    write_doc(db, "uscis_sample_history_load", {"as_of": as_of, "rows": count, "loaded_at": int(time.time() * 1000)})
    spare = os.path.join(folder, LOADED, COUNTED_HISTORY + ".gz")
    if path == spare:
        kept = os.path.join(folder, LOADED, "sample-history.csv.gz")
        os.replace(path, kept)
    else:
        kept = keep_loaded(path, folder, "sample-history.csv")
        if os.path.exists(spare):
            os.remove(spare)
    phase.done("the loaded file kept, compressed")
    if held and os.path.exists(held):
        os.remove(held)
    # The night unit's sign that the first history load has run (HISTORY_STARTED): unlike the copy above, which a
    # stopped load sets aside, it stays, so one stopped night never ends the nightly history loads.
    with open(os.path.join(folder, LOADED, HISTORY_STARTED), "w") as f:
        f.write(as_of + "\n")
    if os.path.exists(figures_path):
        os.remove(figures_path)
    note = (f"{as_of}: {count:,} history rows, {counts.get('put', 0):,} written, {counts.get('change', 0):,} updated, "
            f"{counts.get('delete', 0):,} deleted, {len(figs['figures'])} step figures, "
            f"{len(nxt['entries'])} statuses with what comes next, {waits_note}")
    # The history brings each notice's own date: the last weeks' decisions take USCIS's day (small keyed writes).
    from lib_days import today_et

    dated, all_dated = redate(db, kept, (today_et() - dt.timedelta(days=REFINE_DAYS)).isoformat())
    note += dated
    phase.done("the decisions dated by USCIS's notices")
    cases = kept_copy(folder, "sample-cases.csv")
    note += f", {write_day_figures(db, cases, settled_day(cases))}"
    phase.done("the figures by day")
    print(note)
    recorded = record_run(db, f"{SCRIPT}:history", status="ok" if all_dated else "failed",
                          rows_written=sum(counts.values()), note=note, started_at=started)
    return 0 if recorded and all_dated else 1


# The cases table loads in the night window only, 1:00 to 4:59 AM Eastern, as the site's deploys do. About three million
# cases change a day once every case is seen again within two days, and a load started at 5:22 AM on Dec 2 2026 (a
# finished block request) wrote for 14 minutes, stalled the site's reads and timed out. Outside the window a load writes
# the figures, which every page and block page reads; the 3:40 AM run loads the table. A typed receipt has its own load.
NIGHT_HOURS = range(1, 5)


def figures_only_now(figures_only: bool, full: bool, now: dt.datetime | None = None) -> bool:
    """Whether this load writes the figures only: asked to, or outside the night window unless --full."""
    from zoneinfo import ZoneInfo
    if figures_only:
        return True
    if full:
        return False
    when = (now or dt.datetime.now(dt.timezone.utc)).astimezone(ZoneInfo("America/New_York"))
    return when.hour not in NIGHT_HOURS


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("load")
    p.add_argument("folder")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--figures-only", action="store_true", help="write the figures, leave the cases table for the night")
    p.add_argument("--full", action="store_true", help="load the cases table outside the night window too (by hand)")
    t = sub.add_parser("typed", help="the typed numbers' answers (typed-cases.csv), put in place in minutes")
    t.add_argument("folder")
    b = sub.add_parser("blocks", help="an asked block's figures (block-figures.json), put in place in minutes")
    b.add_argument("folder")
    b.add_argument("--after-load", action="store_true",
                   help="put back the kept blocks a full load just wrote an older reading of (loaded/blocks-recent.json)")
    h = sub.add_parser("history", help="each receipt's statuses (sample-history.csv) and the step times worked out from them")
    h.add_argument("folder")
    h.add_argument("--budget-min", type=float, default=None,
                   help="stop the writes cleanly after this many minutes from the start (the caller's limit, less a margin)")
    h.add_argument("--count-only", action="store_true",
                   help="read the file and store what's counted from it; leave the table to the night's load")
    h.add_argument("--dry-run", action="store_true",
                   help="count what comes next after each status, per form, from the file; write nothing")
    k = sub.add_parser("pack", help="compress the inbox's two big files where they lie, once a load has read them")
    k.add_argument("folder")
    f = sub.add_parser("day-figures", help="every figure counted by the day, again, from what's stored and the last loaded file")
    f.add_argument("folder")
    d = sub.add_parser("petition-days", help="each block's I-140 decisions by day, from the last loaded history file")
    d.add_argument("folder")
    w = sub.add_parser("weekly-waits", help="how long each week's approvals had waited, from the last loaded history file")
    w.add_argument("folder")
    w.add_argument("--dry-run", action="store_true", help="print each form's newest week; write nothing")
    w = sub.add_parser("form-pace", help="the forms USCIS has stopped, slowed or started on again, from the last loaded history file")
    w.add_argument("folder")
    w.add_argument("--dry-run", action="store_true", help="print every note the days hold; write nothing")
    w = sub.add_parser("filed-months", help="what became of each month's I-130s and I-129Fs, from the last loaded files")
    w.add_argument("folder")
    w.add_argument("--dry-run", action="store_true", help="print the newest months; write nothing")
    w = sub.add_parser("month-lines", help="how each filing month empties out week by week, from the last loaded files")
    w.add_argument("folder")
    w.add_argument("--dry-run", action="store_true", help="print each form's newest month; write nothing")
    w = sub.add_parser("decision-letters", help="the decisions of the last finished days by the letters on the receipt")
    w.add_argument("folder")
    w.add_argument("--dry-run", action="store_true", help="print each form's counts; write nothing")
    n = sub.add_parser("base", help="make the file the next load diffs against from what the cases table holds")
    n.add_argument("folder")
    n.add_argument("--budget-min", type=float, default=None, help="give up, changing nothing, after this many minutes")
    n = sub.add_parser("dates", help="date the changes the last load wrote by USCIS's own notices, and count the days again")
    n.add_argument("folder")
    r = sub.add_parser("redate", help="date the decisions since a day by USCIS's own notices (the column, its index, the days)")
    r.add_argument("folder", help="the sample's folder (its loaded copy of sample-history.csv is read)")
    r.add_argument("--since", required=True, help="the first sighting day to re-date, YYYY-MM-DD")
    args = ap.parse_args()
    if args.cmd == "base":
        return base_from_table(args.folder, None if args.budget_min is None else args.budget_min * 60)
    if args.cmd == "dates":
        from lib_db import Database

        return date_new_moves(Database(), args.folder)
    if args.cmd == "redate":
        if not DAY.match(args.since):
            ap.error("--since takes YYYY-MM-DD")
        from lib_db import Database

        db = Database()
        ensure_events(db)
        path = kept_copy(args.folder, "sample-history.csv") or os.path.join(args.folder, LOADED, "sample-history.csv.gz")
        note, done = redate(db, path, args.since, budget_s=40 * 60)
        cases = kept_copy(args.folder, "sample-cases.csv")
        note += f"; {write_day_figures(db, cases, settled_day(cases))}"
        print(f"since {args.since}{note}")
        return 0 if done else 1
    if args.cmd == "day-figures":
        from lib_db import Database

        cases = kept_copy(args.folder, "sample-cases.csv")
        print(write_day_figures(Database(), cases, settled_day(cases)))
        return 0
    if args.cmd == "pack":
        print(f"compressed in the inbox: {', '.join(pack_sent(args.folder)) or 'nothing left to compress'}")
        return 0
    if args.cmd == "typed":
        return load_typed(args.folder)
    if args.cmd == "blocks":
        return load_blocks(args.folder, args.after_load)
    if args.cmd == "petition-days":
        return load_petition_days(args.folder)
    if args.cmd == "decision-letters":
        return load_decision_letters(args.folder, args.dry_run)
    if args.cmd == "filed-months":
        return load_filed_months(args.folder, args.dry_run)
    if args.cmd == "month-lines":
        return load_month_lines(args.folder, args.dry_run)
    if args.cmd == "form-pace":
        return load_form_pace(args.folder, args.dry_run)
    if args.cmd == "weekly-waits":
        return load_weekly_waits(args.folder, args.dry_run)
    if args.cmd == "history" and args.dry_run:
        return dry_run_history(args.folder)
    if args.cmd == "history":
        return load_history(args.folder, None if args.budget_min is None else args.budget_min * 60, args.count_only)
    try:
        figures_only = figures_only_now(args.figures_only, args.full)
        if figures_only and not args.figures_only:
            print("outside the night window: the figures now, the cases table at the 3:40 AM run")
        return load(args.folder, args.dry_run, figures_only)
    except SampleError as exc:
        print(f"refused: {exc}", file=sys.stderr)
        from lib_db import Database, record_run

        record_run(Database(), SCRIPT, status="failed", rows_written=0, note=f"refused: {exc}"[:500])
        return 1


if __name__ == "__main__":
    sys.exit(main())

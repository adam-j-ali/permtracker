"""Which petition an I-485 was filed with, read off the receipt numbers around it (M4980, Dec 29 2026).

USCIS's status page never says. An online (IOE) package's forms take numbers in a row, so the petition that came with an
I-485 sits right beside it. Measured on every IOE number of the sample that day (2.6 million I-485s), by how often the
I-485 is denied when the form at that distance is (6 in 100 of I-485s at any distance are):

- an I-130 one number after it: 77; two after it (a work permit or travel document between): 79; three after: 15, one
  before: 13. The I-130 at one or two after, with no other I-485 between, is taken: 52 in 100 I-485s;
- an I-140 one number before it, then the travel document and the work permit: 78 (that order, or the two swapped behind
  an earlier person's travel document: 73). Any I-140 one before it: 34, too loose, and none at any distance is left to
  go by (an employer's I-140s come in runs): under 1 in 100 I-485s are taken, most of the job ones staying "alone".

Everything else is "alone": no petition beside it, or none that can be told. A case is never guessed into a kind, and a
dependant's I-485 behind a job filer's package stays "alone" too (its denial tracked the I-140's only 63 in 100). The
pages name the same three kinds (src/lib/i485FiledWith.ts).
"""
from __future__ import annotations

from collections import deque
from typing import Callable

I130, I140, ALONE = "i130", "i140", "alone"
FILED_WITH = (I130, I140, ALONE)
# The forms the rule looks at; every other number beside an I-485 reads the same as none.
_READ = frozenset({"I-485", "I-130", "I-140", "I-765", "I-131"})
# How far either way the rule looks, in receipt numbers.
_REACH = 2


def _kind(form: Callable[[int], str | None], n: int) -> str:
    if form(n + 1) == "I-130" or (form(n + 2) == "I-130" and form(n + 1) != "I-485"):
        return I130
    if form(n - 1) == "I-140":
        after = (form(n + 1), form(n + 2))
        if after == ("I-131", "I-765") or (after == ("I-765", "I-131") and form(n - 2) == "I-131"):
            return I140
    return ALONE


class Packages:
    """Tells each I-485's kind from cases given in receipt order, a few held at a time. `tell(item, kind)` is called once
    for each I-485, after the numbers beside it have been read; call close() after the last case. A paper receipt
    (not IOE) is "alone": its package can't be read this way."""

    def __init__(self, tell: Callable[[object, str], None]):
        self._tell = tell
        self._forms: dict[int, str] = {}
        self._held: deque[int] = deque()  # numbers read, oldest first
        self._waiting: deque[tuple[int, object]] = deque()  # I-485s whose later neighbours aren't all read

    def add(self, receipt: str, form: str, item=None) -> None:
        if form not in _READ:
            return
        if not receipt.startswith("IOE"):
            if form == "I-485":
                self._tell(item, ALONE)
            return
        n = int(receipt[3:])
        while self._waiting and self._waiting[0][0] + _REACH < n:
            self._settle()
        self._forms[n] = form
        self._held.append(n)
        if form == "I-485":
            self._waiting.append((n, item))
        low = min(n, self._waiting[0][0] if self._waiting else n) - _REACH
        while self._held[0] < low:
            del self._forms[self._held.popleft()]

    def _settle(self) -> None:
        n, item = self._waiting.popleft()
        self._tell(item, _kind(self._forms.get, n))

    def close(self) -> None:
        while self._waiting:
            self._settle()


class MonthsByKind:
    """A counter for ingest_uscis_sample's one read of the cases (add, out): each kind's I-485s by the month filed, as
    [cases, still open, approved]. `open_groups` are the sample's groups that mean no decision yet."""

    def __init__(self, open_groups) -> None:
        self._open = frozenset(open_groups)
        self._months: dict[str, dict[str, list[int]]] = {k: {} for k in FILED_WITH}
        self._packages = Packages(self._count)

    def add(self, r: str, row) -> None:
        self._packages.add(r, row["form"], (row["month"], row["grp"]))

    def _count(self, item, kind: str) -> None:
        month, grp = item
        if month:
            t = self._months[kind].setdefault(month, [0, 0, 0])
            t[0] += 1
            t[1] += grp in self._open
            t[2] += grp == "approved"

    def out(self) -> dict[str, dict[str, list[int]]]:
        self._packages.close()
        return {kind: {m: by[m] for m in sorted(by)} for kind, by in self._months.items()}

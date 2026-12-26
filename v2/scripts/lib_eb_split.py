"""Employment-based I-485s apart from the rest, inferred from the receipt numbers (plan N27 L, Nov 29 2026).

USCIS's status page never says an I-485's basis, and its case status API doesn't either. What the numbers show: an
employment-based I-485 with a job offer is filed with Supplement J, which gets its own receipt, and an online package's
forms take numbers in a row. Measured on the sample's 13 newest blocks (IOE09350 to IOE09362, 12,182 I-485Js, Nov 29
2026): 57.7% of I-485Js have an I-485 two numbers before and an I-765 one before, against 8.1% at the same spacing 50
numbers away and 8.4% with the forms shuffled within each 1,000 numbers; and in those packages the work permit and
the travel document are both approved 2.4 times as often as two unrelated cases would be. So the I-485 two before an
I-485J is that I-485J's own: a block-level inference, never a claim about one case.

Per block: every I-485J (counted, each an employment-based applicant with a job offer), those whose package sits in that
usual order (`paired`), and the share that would by chance (`chance`, the same test 50 numbers along). The pairing
holds in a block with at least FLOOR paired and RATIO times chance; only then are the paired I-485s' statuses given,
each share corrected for the coincidences (a chance pair's I-485 is taken to look like the block's I-485s as a whole)
and its 95% Wilson range (scripts/lib_wilson.py) widened by the chance rate's own range. A spouse's or child's I-485
has no Supplement J, and nor do national interest waiver and EB-1A cases: they stay with the rest, and the pages say so.
"""
from __future__ import annotations

from typing import Iterable

from lib_wilson import wilson_interval

FLOOR = 30          # no share from fewer paired I-485s
RATIO = 3.0         # the pairing must beat chance this many times over
SHIFT = 50          # the chance test looks this many numbers along
BLOCK_SIZE = 100_000
SHOWN = {"approved": ("approved",), "waiting": ("waiting", "rfe"),
         "closed": ("denied", "withdrawn", "closed", "revoked", "rejected", "decided", "other")}


def _pos(receipt: str) -> int:
    return int(receipt[8:])


def _share(k: int, n: int, f: float, f_lo: float, f_hi: float, m: float) -> dict:
    """k of n paired I-485s in a status, corrected for a share f of chance pairs that look like the block (m)."""
    def fix(p: float, ff: float) -> float:
        return min(1.0, max(0.0, (p - ff * m) / (1 - ff))) if ff < 1 else 0.0

    lo, hi = wilson_interval(k, n) or (0.0, 100.0)
    lo, hi = lo / 100, hi / 100
    cands = [fix(p, ff) for p in (lo, hi) for ff in (f_lo, f_hi)]
    share = fix(k / n, f)
    return {"count": k, "share": round(share, 4), "low": round(min(cands + [share]), 4), "high": round(max(cands + [share]), 4)}


def block_split(rows: Iterable[tuple[str, str, str]]) -> dict:
    """One block's split from its (receipt, form, group) rows, in any order."""
    at: dict[int, tuple[str, str]] = {}
    for receipt, form, grp in rows:
        at[_pos(receipt)] = (form or "", grp)
    form = lambda n: at.get(n, ("", ""))[0]  # noqa: E731

    def signed(j: int, shift: int = 0) -> bool:
        return form(j + shift - 2) == "I-485" and form(j + shift - 1) == "I-765"

    js = sorted(n for n, (f, _) in at.items() if f == "I-485J")
    i485 = [g for f, g in at.values() if f == "I-485"]
    paired = [j for j in js if signed(j)]
    by_chance = sum(1 for j in js if signed(j, SHIFT if j + SHIFT < BLOCK_SIZE else -SHIFT))
    n_j, n_s = len(js), len(paired)
    chance = by_chance / n_j if n_j else 0.0
    out = {"i485": len(i485), "filedWithJ": n_j, "paired": n_s, "chance": round(chance, 4), "holds": False}
    if n_s < FLOOR or n_j == 0 or n_s / n_j < RATIO * max(chance, 1 / n_j):
        return out
    # Chance pairs among the paired: those I-485Js that don't really sit after their own I-485 yet look as if they do.
    true = max(0.0, min(n_s, (n_s - chance * n_j) / (1 - chance))) if chance < 1 else 0.0
    f = (n_s - true) / n_s
    c_lo, c_hi = (x / 100 for x in (wilson_interval(by_chance, n_j) or (0.0, 100.0)))
    f_at = lambda c: max(0.0, min(1.0, (n_s - max(0.0, min(n_s, (n_s - c * n_j) / (1 - c)))) / n_s)) if c < 1 else 1.0  # noqa: E731
    f_lo, f_hi = f_at(c_lo), f_at(c_hi)
    out.update({"holds": True, "estPaired": round(true)})
    for key, groups in SHOWN.items():
        k = sum(1 for j in paired if at[j - 2][1] in groups)
        m = (sum(1 for g in i485 if g in groups) / len(i485)) if i485 else 0.0
        out[key] = _share(k, n_s, f, f_lo, f_hi, m)
    return out


class BlockSplits:
    """Every online block's split, from its rows in receipt order, one block held at a time; blocks with no I-485J left
    out."""

    def __init__(self) -> None:
        self._made: dict[str, dict] = {}
        self._cur: str | None = None
        self._buf: list[tuple[str, str, str]] = []

    def add(self, receipt: str, form: str, grp: str) -> None:
        if not receipt.startswith("IOE"):
            return
        block = receipt[:8]
        if block != self._cur:
            self._close()
            self._cur = block
        self._buf.append((receipt, form, grp))

    def _close(self) -> None:
        if self._buf:
            got = block_split(self._buf)
            if got["filedWithJ"]:
                self._made[self._cur] = got
        self._buf = []

    def out(self) -> dict[str, dict]:
        self._close()
        return self._made


def eb_split(rows: Iterable[tuple[str, str, str]]) -> dict[str, dict]:
    """BlockSplits over (receipt, form, group) rows in receipt order."""
    splits = BlockSplits()
    for receipt, form, grp in rows:
        splits.add(receipt, form, grp)
    return splits.out()

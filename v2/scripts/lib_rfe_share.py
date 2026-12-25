"""How many of the cases the sample read ever showed a request for evidence, by form.

USCIS shows one status at a time. A case already decided when the sample first read it shows only its decision, so a
request it had before can't be seen: those cases are left out, and the share is of the cases first read while still
open. A case counts once, however many requests it showed; an answer received counts too, since one follows a request.
The share is what the sample has seen so far, so it can only grow as those cases move.

The sample reads whole blocks of neighbouring numbers, and neighbours were filed together, so its cases aren't
independent draws. The 95% margin is the ratio estimator's over blocks (a receipt's first BLOCK characters), which is
wider than one that takes every case as its own draw. No share from under FLOOR cases or fewer than MIN_BLOCKS blocks.

What became of each month's I-140 requests (`months`) counts only the requests we saw arrive: first seen within
ENTRY_SLACK_DAYS of their own day. One already waiting at our first look was found because it was still waiting, and those
decided sooner had left our sight, so counting it would make an older month look mostly refused (Dec 24 2026: 74% of
November's decided ones approved, 11% of July's, from that alone). A month under MONTH_FLOOR requests is left out.

`RfeShares.watch` sits in the history load's one read of the file (rows sorted by receipt, then day). Counts only: no
receipt number is kept.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Iterable, Iterator

from lib_step_times import ENTRY_SLACK_DAYS, FINAL, Visit, dated, step_of

FORMS = ("I-140", "I-485", "I-765", "I-130")
FLOOR = 30
MIN_BLOCKS = 10
MONTH_FORM = "I-140"
MONTH_FLOOR = 100
BLOCK = 8  # "IOE09366"
ASKED = frozenset({"evidence", "evidence-answered"})


def ratio_margin(pairs: Iterable[tuple[int, int]]) -> tuple[float, float] | None:
    """(share, half-width of its 95% interval) from each block's (cases, asked)."""
    rows = list(pairs)
    n = sum(a for a, _ in rows)
    if n == 0 or len(rows) < 2:
        return None
    p = sum(k for _, k in rows) / n
    spread = sum((k - p * a) ** 2 for a, k in rows)
    return p, 1.96 * (len(rows) / (len(rows) - 1) * spread) ** 0.5 / n


class RfeShares:
    def __init__(self) -> None:
        self.blocks: dict[str, dict[str, list[int]]] = {f: defaultdict(lambda: [0, 0]) for f in FORMS}
        self.months: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])  # month asked: requests, approved, ended

    def _month(self, form: str, rows: list[tuple]) -> None:
        """One I-140's first request, in the month it was sent, if we saw it arrive."""
        if form != MONTH_FORM or not any(step_of(str(r[2]), str(r[3])) == "evidence" for r in rows):
            return
        steps = dated(Visit(str(r[2]), str(r[3]), r[5], r[6], r[4] or None) for r in rows)
        at = next(i for i, d in enumerate(steps) if d.step == "evidence")
        ask = steps[at]
        if ask.start is None or ask.since is None or ask.since > ENTRY_SLACK_DAYS:
            return
        end = next((d for d in steps[at + 1:] if d.step in FINAL), None)
        cell = self.months[ask.start[:7]]
        cell[0] += 1
        if end:
            cell[1 if end.visit.grp == "approved" else 2] += 1

    def _close(self, receipt: str | None, form: str, open_first: bool, asked: bool) -> None:
        if receipt and open_first and form in self.blocks:
            cell = self.blocks[form][receipt[:BLOCK]]
            cell[0] += 1
            cell[1] += int(asked)

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, grp, ...), counting each receipt as it ends."""
        cur, form, open_first, asked, held = None, "", False, False, []
        for row in rows:
            receipt, step = row[0], step_of(str(row[2]), str(row[3]))
            if receipt != cur:
                self._close(cur, form, open_first, asked)
                self._month(form, held)
                cur, form, open_first, asked, held = receipt, "", step not in FINAL, False, []
            form = row[1] or form
            asked = asked or step in ASKED
            held.append(row)
            yield row
        self._close(cur, form, open_first, asked)
        self._month(form, held)

    def figures(self, as_of: str) -> dict:
        """The doc the page reads ('uscis_sample_rfe')."""
        out = []
        for form in FORMS:
            cells = [tuple(c) for c in self.blocks[form].values()]
            cases, asked = sum(a for a, _ in cells), sum(k for _, k in cells)
            got = ratio_margin(cells) if cases >= FLOOR and len(cells) >= MIN_BLOCKS else None
            if got:
                p, m = got
                out.append({"form": form, "cases": cases, "asked": asked, "blocks": len(cells), "share": round(100 * p, 2),
                            "low": round(100 * max(0.0, p - m), 2), "high": round(100 * min(1.0, p + m), 2)})
        months = [[m, *c] for m, c in sorted(self.months.items(), reverse=True) if c[0] >= MONTH_FLOOR]
        return {"as_of": as_of, "forms": out, "months": months}

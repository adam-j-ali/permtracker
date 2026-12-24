"""Each online receipt block's I-140s: how many, how many are still open, and the approvals and denials on each day.

USCIS's case status page never says whether a petition was filed with premium processing. The days say it instead: in a
block whose cases were received within a week or two of each other, approvals pile up as the 15 business days of 8 CFR
106.4(e) run out, and again as the 45 of a national interest waiver or a multinational manager's petition do. A block's
page draws those days (src/lib/blockPremium.ts holds the rule and when it's clear enough to show).

`PetitionDays.watch` sits in the history load's one read of the file (rows sorted by receipt, then day). The day is the
one USCIS's own words give for its decision; a later status that carries another day ("Approval Case Decision Rendered")
never moves it, and a decision with no day of its own is counted without one. Counts only: no receipt number is kept.
"""
from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Iterator

FORM = "I-140"
BLOCK = 8  # "IOE09374": an online block's 100,000 numbers
MIN_CASES = 500
DECIDED = {"approved": re.compile(r"^case (was )?approved\b", re.I), "denied": re.compile(r"^case was denied\b", re.I)}
OPEN = frozenset({"waiting", "rfe"})


class PetitionDays:
    def __init__(self) -> None:
        self.blocks: dict[str, dict] = {}

    def _close(self, receipt: str | None, form: str, grp: str, days: dict[str, str]) -> None:
        if not receipt or form != FORM or not receipt.startswith("IOE"):
            return
        b = self.blocks.setdefault(receipt[:BLOCK], {"cases": 0, "open": 0, "undated": 0, "days": defaultdict(lambda: [0, 0])})
        b["cases"] += 1
        if grp in OPEN:
            b["open"] += 1
        elif grp in DECIDED:
            if grp in days:
                b["days"][days[grp]][0 if grp == "approved" else 1] += 1
            else:
                b["undated"] += 1

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, grp, usc_on, ...), counting each receipt as it ends."""
        cur, form, grp, days = None, "", "", {}
        for row in rows:
            if row[0] != cur:
                self._close(cur, form, grp, days)
                cur, form, grp, days = row[0], "", "", {}
            form, grp = row[1] or form, str(row[3])
            says = DECIDED.get(grp)
            # The newest wording's day stands: a case denied, reopened and denied again was decided on its last day.
            if says and row[4] and says.search(str(row[2])):
                days[grp] = str(row[4])[:10]
            yield row
        self._close(cur, form, grp, days)

    def figures(self) -> dict[str, dict]:
        """{block: {cases, open, undated, days: [[day, approved, denied], ...]}}, days in order."""
        return {name: {"cases": b["cases"], "open": b["open"], "undated": b["undated"],
                       "days": [[d, *n] for d, n in sorted(b["days"].items())]}
                for name, b in sorted(self.blocks.items()) if b["cases"] >= MIN_CASES}

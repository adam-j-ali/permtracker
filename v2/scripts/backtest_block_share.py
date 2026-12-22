#!/usr/bin/env python3
"""Does a receipt block's approved share say its waiting cases are about to be decided? A replay, nothing shown.

The question: "when a block passes X% approved, a case still waiting in it is likely decided in the next month". Every
case the sample holds carries the day USCIS's page gives its newest status, so a block's past can be rebuilt: on any
day, how many of a form's cases there were already approved, how many still waited, and how many of those were decided in
the 30 days after. No history of our own checks is needed.

For each fully checked block and form, on the first of each month: the share approved that day, and the share of the
cases then waiting that were decided (approved or denied) within 30 days. Then, by approved share in tens:
- how often a waiting case was decided within 30 days, over every case and for the middle block;
- a test out of sample: the rates learned on the earlier half of the days, scored (Brier) on the later half against two
  simple rivals, the form's own overall rate and the block's rate over the 30 days before.

What it can't see: a case whose page moved again after its approval (a card mailed) carries the later day, so a decision
reads a little late; a case transferred or withdrawn counts as neither waiting nor decided. A block's receipts span a
few days to a few weeks, so a day counts only from 30 days after the block's receipt day.

Run Dec 22 2026 over 40 of the 250 blocks checked whole: the approved share doesn't say it. For an N-400 the middle
block's chance of a decision in the next 30 days rises from 2% under a tenth approved to 29% at 60% to 70%, then falls;
an I-485's reaches 14%; the other forms show no steady direction. Out of sample it did better than the form's own rate
only for the N-400 (error 0.082 against 0.086) and, barely, the I-131 and I-485, and the block's own last 30 days did
better than it on seven forms of nine. So no threshold has earned a line on the block page.

Read-only: it reads one block at a time by its receipt range and prints.

    python3 scripts/backtest_block_share.py [--blocks 40] [--pause 0.2]
"""
from __future__ import annotations

import argparse
import datetime as dt
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_db import Database, query_rows  # noqa: E402
from lib_shares import approved_share_of_every_case

FORMS = ("I-765", "I-131", "I-485", "I-130", "I-140", "I-129", "I-90", "N-400", "I-751")
AHEAD = 30
#: Fewer of a form's cases, or fewer still waiting, than these say nothing about a block.
MIN_CASES = 200
MIN_WAITING = 30
DECIDED = ("approved", "denied")

BLOCK_SQL = """
SELECT form, grp, usc_on, status LIKE 'Case Was Received%' got, count(*), max(last_seen)
  FROM (SELECT form, grp, usc_on, status, last_seen, max(first_seen) FROM uscis_sample_history
         WHERE receipt >= ? AND receipt < ? GROUP BY receipt)
 WHERE usc_on IS NOT NULL GROUP BY 1, 2, 3, 4"""

Row = tuple[str, str, str, int, int]


def month_starts(first: dt.date, last: dt.date) -> list[dt.date]:
    out, d = [], first.replace(day=1)
    while d <= last:
        if d >= first:
            out.append(d)
        d = (d.replace(day=28) + dt.timedelta(days=5)).replace(day=1)
    return out


def readings(rows: list[Row], received: dt.date, checked: dt.date) -> list[tuple[dt.date, float, float, int, int]]:
    """One form in one block: (day, share approved, share decided in the 30 days before, waiting, decided in the 30 after)."""
    decided = sorted((dt.date.fromisoformat(on), grp, n) for _f, grp, on, _g, n in rows if grp in DECIDED)
    waiting_now = sum(n for _f, grp, _on, _g, n in rows if grp in ("waiting", "rfe"))
    # Every case in the block, the waiting ones too: a share of the block, never an approval rate over decisions.
    cases = waiting_now + sum(n for *_x, n in decided)
    if cases < MIN_CASES:
        return []
    out = []
    ahead = dt.timedelta(days=AHEAD)
    for day in month_starts(received + ahead, checked - ahead):
        approved = sum(n for on, grp, n in decided if on <= day and grp == "approved")
        done = sum(n for on, _g, n in decided if on <= day)
        waiting = cases - done
        if waiting < MIN_WAITING:
            continue
        soon = sum(n for on, _g, n in decided if day < on <= day + ahead)
        before = sum(n for on, _g, n in decided if day - ahead < on <= day)
        out.append((day, approved_share_of_every_case(approved, cases), before / (waiting + before), waiting, soon))
    return out


def ten(share: float) -> int:
    return min(int(share * 10), 9)


def brier(rows: list[tuple[float, int, int]]) -> float:
    """Mean squared error per case: (chance said, waiting, decided soon)."""
    cases = sum(w for _p, w, _s in rows)
    return sum(s * (1 - p) ** 2 + (w - s) * p ** 2 for p, w, s in rows) / cases if cases else 0.0


def report(form: str, got: list[tuple[str, dt.date, float, float, int, int]]) -> list[str]:
    lines = [f"\n{form}: {len({g[0] for g in got})} blocks, {len(got)} block-days, {sum(g[4] for g in got):,} waiting cases asked"]
    lines.append("  approved so far   block-days   decided within 30 days: all cases   middle block   (middle half)")
    bins: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for _b, _d, share, _before, waiting, soon in got:
        bins[ten(share)].append((waiting, soon))
    for k in sorted(bins):
        rates = sorted(s / w for w, s in bins[k])
        pooled = sum(s for _w, s in bins[k]) / sum(w for w, _s in bins[k])
        half = (f"{rates[len(rates) // 4]:.0%} to {rates[(3 * len(rates)) // 4]:.0%}" if len(rates) >= 4 else "few")
        lines.append(f"  {k * 10:>3}% to {k * 10 + 10:>3}%   {len(rates):>9}   {pooled:>31.0%}   {statistics.median(rates):>12.0%}   ({half})")
    days = sorted({g[1] for g in got})
    if len(days) >= 4:
        cut = days[len(days) // 2]
        # What a reader on `cut` could have known: only days whose 30 days had passed.
        learn = [g for g in got if g[1] <= cut - dt.timedelta(days=AHEAD)]
        test = [g for g in got if g[1] >= cut]
        if learn and test:
            overall = sum(g[5] for g in learn) / sum(g[4] for g in learn)
            by: dict[int, list[int]] = defaultdict(lambda: [0, 0])
            for g in learn:
                by[ten(g[2])][0] += g[4]
                by[ten(g[2])][1] += g[5]
            said = [((by[ten(g[2])][1] / by[ten(g[2])][0]) if by[ten(g[2])][0] else overall, g[4], g[5]) for g in test]
            lines.append(f"  out of sample from {cut}: error {brier(said):.4f} by approved share, "
                         f"{brier([(overall, g[4], g[5]) for g in test]):.4f} by the form's own rate, "
                         f"{brier([(g[3], g[4], g[5]) for g in test]):.4f} by the block's last 30 days (lower is better)")
    return lines


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--blocks", type=int, default=40)
    ap.add_argument("--pause", type=float, default=0.2)
    a = ap.parse_args()
    db = Database()
    whole = [str(r[0]) for r in query_rows(db, "SELECT block FROM uscis_sample_block_rows WHERE kind = 'online' AND "
                                               "json_extract(json, '$._walked_share') >= 0.99 ORDER BY block")]
    step = max(1, len(whole) // a.blocks)
    picked = whole[::step][:a.blocks]
    got: dict[str, list] = defaultdict(list)
    slowest = 0.0
    for block in picked:
        rows = []
        # Ten thousand numbers a read: a whole block in one held the live database near two seconds.
        for tenth in range(10):
            t0 = time.monotonic()
            rows += query_rows(db, BLOCK_SQL, [f"{block}{tenth}0000", f"{block}{tenth}9999~"])
            slowest = max(slowest, time.monotonic() - t0)
            time.sleep(a.pause)
        days = sorted(d for f, _g, on, got_it, n, _l in rows if int(got_it) for d in [str(on)] * int(n))
        if not days:
            continue
        received = dt.date.fromisoformat(days[len(days) // 2])
        checked = min(dt.date.fromisoformat(str(r[5])) for r in rows)
        for form in FORMS:
            mine = [(str(f), str(g), str(on), int(r), int(n)) for f, g, on, r, n, _l in rows if f == form]
            got[form] += [(block, *r) for r in readings(mine, received, checked)]
    print(f"{len(whole)} blocks are checked whole; {len(picked)} read, {picked[0]} to {picked[-1]}; slowest read {slowest:.1f} s")
    for form in FORMS:
        if got[form]:
            print("\n".join(report(form, got[form])))
    return 0


if __name__ == "__main__":
    sys.exit(main())

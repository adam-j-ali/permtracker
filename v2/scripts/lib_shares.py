"""The approval and denial rate over decisions, one rule for the data scripts (D4, Nov 25 2026).

The site's copy is convex/lib/approval.ts. Over DECISIONS: denied / (certified + denied); a withdrawal is on neither
side. A page's floor (how many decisions it needs before printing a rate) stays with the page.
"""

from __future__ import annotations


def denial_rate_pct(denied: int, decided: int) -> float | None:
    """denied / decided as a percent to two decimals, decided being certified plus denied; None when nothing was decided."""
    if not decided or decided <= 0:
        return None
    return round(denied / decided * 100, 2)


def approved_share_of_decisions(approved: int, denied: int) -> float | None:
    """approved / (approved + denied) as a fraction from 0 to 1, as convex/lib/approval.ts approvedShareOfDecisions;
    None when nothing was decided. A request still waiting on its answer is on neither side."""
    decided = approved + denied
    return approved / decided if decided > 0 else None


def approved_share_of_every_case(approved: int, cases: int) -> float:
    """Approved cases over every case, waiting ones too, from 0 to 1: how far a group has got, never an approval rate."""
    return approved / cases if cases else 0.0

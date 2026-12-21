"""The live search copy of a PERM case (perm_live_recent), moved in the same write as the case itself.

`perm_live_recent` holds every case the published files don't, with its employer's slug: employer pages, the case
search and several counts read it. build_entity_detail.py rebuilds it after the case passes that rebuild everything,
but a status also moves in the daytime pass and in the 5-minute check of watched cases, and until the next rebuild the
copy kept the old word: 111 cases read one status on their own page and another on their employer's (Dec 21 2026).
Every write that moves a PERM status adds this statement after its own, so the copy can't fall behind.
"""

from __future__ import annotations

from lib_db import et_date, stmt
from lib_case_index import dol_final

# The outcomes that are DOL's decision; an expiry is a clock running out, never a decision seen.
DECISIONS = ("CERTIFIED", "DENIED", "WITHDRAWN")


def live_copy_sql(case_number: str, was: str | None, status: str, is_final: int, stamp_ms: int) -> tuple[str, list]:
    """The copy's own move. It applies only while the case holds `status`, so a write that lost to another job's leaves
    the copy as that job set it. The day a decision was first seen follows the nightly rebuild's rule
    (lib_case_index.first_final_day): an open case moving to one of DECISIONS, kept once set, none while open."""
    decided = et_date(stamp_ms) if is_final and status.upper() in DECISIONS and was and not dol_final("perm", was) else None
    return (
        "UPDATE perm_live_recent SET status=?, is_final=?, "
        "decided_seen=CASE WHEN ?=1 THEN COALESCE(decided_seen, ?) ELSE NULL END "
        "WHERE case_number=? AND (SELECT s.current_status FROM perm_case_status s WHERE s.case_number=perm_live_recent.case_number)=?",
        [status, is_final, is_final, decided, case_number, status])


def live_copy_stmt(case_number: str, was: str | None, status: str, is_final: int, stamp_ms: int) -> dict:
    """The same, as a request for run_groups."""
    return stmt(*live_copy_sql(case_number, was, status, is_final, stamp_ms))

"""The counts by state and decision month survive a run that reads fewer years."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from ingest_perm_disclosure import merge_state_months, state_months  # noqa: E402

fails = 0


def check(name: str, ok: bool) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        fails += 1


FULL = {("CA", "2023-09"): [1, 0, 0],  # a stray row from before the floor
        ("CA", "2023-10"): [10, 1, 2], ("CA", "2024-10"): [20, 2, 3], ("TX", "2023-11"): [5, 0, 0]}
first = merge_state_months(None, state_months({"stateMonths": FULL}, 2024))
check("a stray earlier month isn't counted", "2023-09" not in first["states"]["CA"])
check("the run's months", first["usual"] == {"from": "2023-10", "to": "2024-10"})

# A run over fewer years, with one stray row in an older month and a corrected newer count.
later = merge_state_months(first, state_months(
    {"stateMonths": {("CA", "2023-10"): [1, 0, 0], ("CA", "2024-10"): [21, 2, 3]}}, 2025))
check("older months are untouched", later["states"]["CA"]["2023-10"] == [10, 1, 2])
check("a state the run didn't read stays", later["states"]["TX"] == {"2023-11": [5, 0, 0]})
check("a read month is replaced", later["states"]["CA"]["2024-10"] == [21, 2, 3])
check("the usual months are this run's", later["usual"] == {"from": "2024-10", "to": "2024-10"})

# A run missing the newest file reads nothing of its months.
short = merge_state_months(later, state_months({"stateMonths": {("CA", "2023-10"): [10, 1, 2]}}, 2024))
check("a month past the run's newest stays", short["states"]["CA"]["2024-10"] == [21, 2, 3])

sys.exit(1 if fails else 0)

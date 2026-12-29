"""What a wait table load sends Convex for consulate wait follows: the newest reading's cells, numbers as numbers."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import visa_wait_update as vw  # noqa: E402


def test_body_shape_and_numbers() -> None:
    rows = [["2026-11-20", "Hyderabad", "H,L,O,P,Q", "next", "1.5 Months", "value", "1.5", "month", None, "45"],
            ["2026-11-20", "Mumbai (Bombay)", "H,L,O,P,Q", "next", "NA", "na", None, None, None, None]]
    body = vw.wait_body(rows)
    assert body == {"reading": "2026-11-20", "rows": [
        ["Hyderabad", "H,L,O,P,Q", "next", "1.5 Months", "value", 1.5, "month", None, 45.0],
        ["Mumbai (Bombay)", "H,L,O,P,Q", "next", "NA", "na", None, None, None, None]]}
    assert vw.wait_body([]) is None


if __name__ == "__main__":
    test_body_shape_and_numbers()
    print("ok")

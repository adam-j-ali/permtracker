"""What a load of State's scheduling table sends Convex for consulate month follows: each post's month by kind."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import consulate_update as cu  # noqa: E402

ROWS = [("2026-12-08", "accra", "family", "2023-11"), ("2026-12-08", "kabul", "family", None),
        ("2026-12-08", "accra", "other", "2023-11")]


def test_each_posts_month_by_kind_and_none_where_state_shows_none():
    assert cu.consulate_body(ROWS) == {"asOf": "2026-12-08", "rows": [["accra", "family", "2023-11"], ["kabul", "family", None]]}
    assert cu.consulate_body([]) is None


def test_it_sends_to_the_consulate_route_and_a_refusal_ends_red():
    sent = []
    cu.Database = lambda: None
    cu.query_rows = lambda db, sql: ROWS
    cu.bu.send = lambda body, path="/block-update": sent.append((path, len(body["rows"]))) or {"ok": True}
    assert cu.main([]) == 0 and sent == [("/consulate-update", 2)]
    cu.bu.send = lambda body, path="/block-update": {"ok": False}
    assert cu.main([]) == 1


if __name__ == "__main__":
    test_each_posts_month_by_kind_and_none_where_state_shows_none()
    test_it_sends_to_the_consulate_route_and_a_refusal_ends_red()
    print("ok")

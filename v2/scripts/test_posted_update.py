"""What a posted-times load sends Convex for posted time follows: the newest posting's rows with a figure, nothing else."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import posted_update as pu  # noqa: E402

DOC = {
    "published": "2026-12-15",
    "newest": [
        {"form": "I-485", "subtype": "131A", "office": "FOD", "posted": 9.5, "postedText": "9.5 Months",
         "requestDate": "2025-01-01", "label": "Employment-based adjustment applications", "officeLabel": "All Field Offices"},
        {"form": "I-485", "subtype": "131A-FAM", "office": "HOU", "posted": 14, "postedText": "14 Months",
         "label": "Family-based adjustment applications", "officeLabel": "Houston TX"},
        {"form": "I-765", "subtype": "C9", "office": "NBC", "posted": None, "postedText": "See notes"},
        {"form": "", "subtype": "x", "office": "y", "posted": 1},
        {"form": "I-131", "subtype": "AP", "office": "SCD", "posted": True},
    ],
}


def test_the_rows_with_a_figure_and_the_posting_date():
    body = pu.posted_body(DOC)
    assert body["published"] == "2026-12-15"
    assert [(r["form"], r["subtype"], r["office"], r["posted"]) for r in body["rows"]] == [
        ("I-485", "131A", "FOD", 9.5), ("I-485", "131A-FAM", "HOU", 14)]
    # The receipt date a case may ask about isn't what a follow hears about.
    assert "requestDate" not in body["rows"][0]


def test_nothing_without_a_posting_or_a_figure():
    assert pu.posted_body(None) is None
    assert pu.posted_body({"published": "soon", "newest": DOC["newest"]}) is None
    assert pu.posted_body({"published": "2026-12-15", "newest": [DOC["newest"][2]]}) is None


def test_it_sends_to_the_posted_route_and_a_refusal_ends_red():
    sent = []
    pu.read_doc = lambda db, key: DOC
    pu.Database = lambda: None
    pu.bu.send = lambda body, path="/block-update": sent.append((path, body["published"])) or {"ok": True, "stored": 2, "changed": 1}
    assert pu.main([]) == 0 and sent == [("/posted-update", "2026-12-15")]
    pu.bu.send = lambda body, path="/block-update": {"ok": False}
    assert pu.main([]) == 1
    pu.read_doc = lambda db, key: None
    assert pu.main([]) == 1


if __name__ == "__main__":
    test_the_rows_with_a_figure_and_the_posting_date()
    test_nothing_without_a_posting_or_a_figure()
    test_it_sends_to_the_posted_route_and_a_refusal_ends_red()
    print("ok")

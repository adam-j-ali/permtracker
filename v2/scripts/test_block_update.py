"""The counts a USCIS sample load sends Convex for block follows: blocks and forms only, every number by the site's rule."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import block_update as bu  # noqa: E402


def g(**counts):
    return {k: {"count": v} for k, v in counts.items()}


FIGURES = {
    "as_of": "2026-11-26",
    "by_block": {
        "IOE09366": {"_checked": 100000, "_walked_share": 0.0, "_draws": 100000,
                     "I-765": {"counted": 100, "groups": g(approved=45, denied=5, revoked=1, rfe=2, waiting=40, closed=7)},
                     "bad form": {"counted": 1}},
        "IOE09373": {"_checked": 60000, "I-485": {"counted": 10, "groups": g(approved=1, waiting=9)}},
        "IOE09999": {"_checked": 5},
        "LIN09999": {"I-765": {"counted": 1}},
    },
}


def test_each_block_with_forms_and_its_counts():
    body = bu.block_body(FIGURES)
    assert body["asOf"] == "2026-11-26"
    assert [b["block"] for b in body["blocks"]] == ["IOE09366", "IOE09373"]
    first = body["blocks"][0]
    assert first["every"] is True and first["checked"] == 100000
    assert first["byForm"] == {"I-765": {"total": 100, "approved": 45, "denied": 6, "rfe": 2, "waiting": 40}}


def test_every_number_only_by_the_site_rule():
    body = bu.block_body(FIGURES)
    assert body["blocks"][1]["every"] is False
    walked = bu.block_body({"as_of": "2026-11-26", "by_block": {"IOE09358": {"_walked_share": 0.9996, "I-765": {"counted": 1, "groups": {}}}}})
    assert walked["blocks"][0]["every"] is True


MIX = {
    "IOE09366": {"I-765": [["approved", "", 999]]},
    "EAC359021": {"I-485": [["approved", "", 30], ["denied", "", 2], ["revoked", "", 1], ["rfe", "", 4],
                            ["waiting", "Case Was Received", 50], ["waiting", "", 6], ["closed", "", 7]],
                  "": [["approved", "", 3]]},
    "EAC35902": {"I-485": [["approved", "", 1]]},
}


def test_paper_blocks_from_the_stored_counts():
    """Nov 29 2026: a paper block's followers hear from the counts the load stored, until the estimate covers paper."""
    body = bu.block_body(FIGURES, MIX)
    assert [b["block"] for b in body["blocks"]] == ["EAC359021", "IOE09366", "IOE09373"]
    paper = body["blocks"][0]
    assert paper["every"] is False and paper["checked"] == 0
    assert paper["byForm"] == {"I-485": {"total": 100, "approved": 30, "denied": 3, "rfe": 4, "waiting": 56}}
    # A block the estimate holds keeps the estimate's counts, never the stored mix's.
    assert body["blocks"][1]["byForm"]["I-765"]["total"] == 100


def test_dry_run_sends_nothing(tmp=None):
    import json
    import tempfile
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(FIGURES, f)
    called = []
    bu.send = lambda body, path="/block-update": called.append(body) or {"ok": True, "stored": len(body["blocks"])}
    bu.read_mix = lambda: MIX
    bu.read_day_moves = lambda: None
    assert bu.main([f.name, "--dry"]) == 0 and called == []
    assert bu.main([f.name]) == 0 and len(called) == 1 and len(called[0]["blocks"]) == 3


def test_sends_in_parts_and_ends_red_when_the_stored_counts_cant_be_read():
    import json
    import tempfile
    many = {"as_of": "2026-11-26", "by_block": {f"IOE{i:05d}": {"I-765": {"counted": 1, "groups": {}}} for i in range(bu.PER_SEND + 5)}}
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(many, f)
    called = []
    bu.send = lambda body, path="/block-update": called.append(body) or {"ok": True}
    bu.read_day_moves = lambda: None

    def broken():
        raise OSError("connection refused")

    bu.read_mix = broken
    assert bu.main([f.name]) == 1
    assert [len(c["blocks"]) for c in called] == [bu.PER_SEND, 5]


DAY = {"day": "2026-11-30", "total": 60931, "more": 1, "blocks": [
    ["IOE09391", 17650, [["waiting", "Case Is Being Actively Reviewed By USCIS", 16563], ["approved", "Case Was Approved", 1050],
                         ["denied", "Case Was Denied", 20], ["approved", "Card Was Mailed To Me", 17]]],
    ["EAC359021", 3, [["denied", "Case Was Denied", 3]]],
] + [[f"IOE0938{i}", 2, [["waiting", "Case Was Received", 2]]] for i in range(10)]}


def test_day_moves_body_names_the_most_moved_blocks_with_their_approvals_and_denials():
    body = bu.day_moves_body(DAY)
    assert body["day"] == "2026-11-30" and body["total"] == 60931 and body["blocks"] == 13
    assert len(body["top"]) == bu.DAY_TOP == 10
    assert body["top"][0] == {"block": "IOE09391", "moves": 17650, "approved": 1067, "denied": 20}
    assert body["top"][1] == {"block": "EAC359021", "moves": 3, "approved": 0, "denied": 3}
    assert bu.day_moves_body({}) is None and bu.day_moves_body({"day": "2026-11-30", "total": 0, "blocks": []}) is None


def test_the_day_goes_after_the_blocks_and_a_failed_day_ends_red():
    import json
    import tempfile
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(FIGURES, f)
    paths = []
    bu.send = lambda body, path="/block-update": paths.append(path) or {"ok": True}
    bu.read_mix = lambda: MIX
    bu.read_day_moves = lambda: DAY
    assert bu.main([f.name]) == 0 and paths == ["/block-update", "/block-day-moves"]

    def broken():
        raise OSError("connection refused")

    paths.clear()
    bu.read_day_moves = broken
    assert bu.main([f.name]) == 1 and paths == ["/block-update"]


MONTHS = {
    "as_of": "2026-12-13",
    "by_block": {},
    "by_month": {
        "2026-10": {"_walked_share": 0.25, "_whole": 0,
                    "I-765": {"counted": 400, "drawn_cases": 300, "walked_cases": 100,
                              "groups": {"approved": {"share": 0.5, "low": 0.45, "high": 0.55, "count": 200, "estimated": 9},
                                         "waiting": {"share": 0.5, "low": 0.45, "high": 0.55, "count": 200}}},
                    "N-400": {"counted": 50, "groups": {}},
                    "I-485": {"counted": 0, "groups": {}}},
        "bad": {"I-765": {"counted": 1}},
    },
}


def test_months_carry_only_the_followed_forms_and_what_the_rule_reads():
    body = bu.month_body(MONTHS)
    assert body["asOf"] == "2026-12-13" and list(body["by_month"]) == ["2026-10"]
    month = body["by_month"]["2026-10"]
    assert set(month) == {"_walked_share", "_whole", "I-765"}
    assert month["I-765"] == {"counted": 400, "drawn_cases": 300, "groups": {
        "approved": {"share": 0.5, "low": 0.45, "high": 0.55, "count": 200},
        "waiting": {"share": 0.5, "low": 0.45, "high": 0.55, "count": 200}}}
    assert bu.month_body({"as_of": "2026-12-13", "by_block": {}}) is None


def test_the_followed_forms_are_convex_own_list():
    import re
    ts = (Path(__file__).resolve().parent.parent / "convex/lib/monthAlerts.ts").read_text()
    m = re.search(r"export const MONTH_FORMS = \[([^\]]*)\] as const;", ts)
    assert m and tuple(re.findall(r'"([^"]+)"', m.group(1))) == bu.MONTH_FORMS


def test_the_months_go_last_and_a_failed_send_ends_red():
    import json
    import tempfile
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(MONTHS, f)
    paths = []
    bu.send = lambda body, path="/block-update": paths.append(path) or {"ok": True}
    bu.read_mix = lambda: {}
    bu.read_day_moves = lambda: DAY
    assert bu.main([f.name]) == 0 and paths == ["/block-day-moves", "/month-update"]

    def refused(body, path="/block-update"):
        paths.append(path)
        return {"ok": path != "/month-update"}

    paths.clear()
    bu.send = refused
    assert bu.main([f.name]) == 1 and paths == ["/block-day-moves", "/month-update"]


def test_nothing_is_sent_until_the_live_pages_show_the_day():
    assert bu.day_words("2026-12-04") == "December 4, 2026"
    assert bu.day_words("2026-13-01") is None
    page = {"IOE09366": "moving, December 13, 2026.", "IOE09373": "moving, December 13, 2026."}
    waits = []
    reads = []

    def fetch(block):
        reads.append(block)
        if len(reads) > 2:  # the second read of each page finds the new render
            page[block] = "moving, December 14, 2026."
        return page[block]

    assert bu.pages_show_day("2026-12-14", ["IOE09366", "IOE09373"], fetch=fetch, sleep=waits.append)
    assert len(waits) == 1
    stale = lambda block: "moving, December 13, 2026."  # noqa: E731
    assert not bu.pages_show_day("2026-12-14", ["IOE09366"], fetch=stale, sleep=lambda s: None, tries=3)

    def down(block):
        raise OSError("refused")

    assert not bu.pages_show_day("2026-12-14", ["IOE09366"], fetch=down, sleep=lambda s: None, tries=2)


def test_the_page_check_holds_every_send():
    import json
    import tempfile
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(FIGURES, f)
    called = []
    bu.send = lambda body, path="/block-update": called.append(path) or {"ok": True}
    bu.read_mix = lambda: {}
    bu.read_day_moves = lambda: None
    shown = bu.pages_show_day
    bu.pages_show_day = lambda as_of, blocks: False
    try:
        assert bu.main([f.name, "--check-pages"]) == 1
        assert called == []
        bu.pages_show_day = lambda as_of, blocks: True
        assert bu.main([f.name, "--check-pages"]) == 0
        assert "/block-update" in called
    finally:
        bu.pages_show_day = shown


def test_an_asked_block_is_told_only_once_its_page_shows_its_new_counts():
    """An asked block's own load (Dec 14 2026) comes the same day as the morning's, so the page printing the day proves
    nothing: its followers hear only once the page prints the card's new count, and only for a block every number of
    which is checked (a walk under way would tell a share its later numbers change)."""
    written = {"as_of": "2026-12-14", "made_at": "2026-12-14T21:05:00-05:00", "totals": {"IOE86544": 1263, "IOE09093": 40},
               "by_block": {"IOE86544": {"_checked": 100000, "_walked_share": 1.0,
                                         "I-129": {"counted": 1200, "groups": g(approved=900, waiting=300)}},
                            "IOE09093": {"_checked": 11124, "I-765": {"counted": 40, "groups": g(waiting=40)}}}}
    old = "Every number checked, December 14, 2026 ... The 263 cases in IOE86544 by status"
    new = "Every number checked, December 14, 2026 ... The 1,263 cases in IOE86544 by status"
    reads: list[str] = []
    sent: list[dict] = []
    was = bu.send
    bu.send = lambda body, path="/block-update": sent.append({"path": path, **body}) or {"ok": True, "stored": 1}
    try:
        stale = lambda block: reads.append(block) or old  # noqa: E731
        assert bu.send_asked(written, True, fetch=stale, sleep=lambda s: None) == 1
        assert sent == [] and set(reads) == {"IOE86544"}, "nothing goes while the page shows the morning's count"
        assert bu.send_asked(written, True, fetch=lambda block: new, sleep=lambda s: None) == 0
        assert [b["block"] for b in sent[0]["blocks"]] == ["IOE86544"] and sent[0]["path"] == "/block-update"
        assert sent[0]["asOf"] == "2026-12-14" and sent[0]["blocks"][0]["every"]
        sent.clear()
        unchecked = {**written, "totals": {}}
        assert bu.send_asked(unchecked, True, fetch=lambda block: new, sleep=lambda s: None) == 0 and sent == [], \
            "a block with no card count written has nothing its page can be checked against: never told"
    finally:
        bu.send = was


if __name__ == "__main__":
    test_months_carry_only_the_followed_forms_and_what_the_rule_reads()
    test_the_followed_forms_are_convex_own_list()
    test_the_months_go_last_and_a_failed_send_ends_red()
    test_day_moves_body_names_the_most_moved_blocks_with_their_approvals_and_denials()
    test_the_day_goes_after_the_blocks_and_a_failed_day_ends_red()
    test_each_block_with_forms_and_its_counts()
    test_every_number_only_by_the_site_rule()
    test_paper_blocks_from_the_stored_counts()
    test_dry_run_sends_nothing()
    test_sends_in_parts_and_ends_red_when_the_stored_counts_cant_be_read()
    test_nothing_is_sent_until_the_live_pages_show_the_day()
    test_the_page_check_holds_every_send()
    test_an_asked_block_is_told_only_once_its_page_shows_its_new_counts()
    print("ok")

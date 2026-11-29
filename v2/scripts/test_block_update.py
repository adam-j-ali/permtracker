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
    bu.send = lambda body: called.append(body) or {"ok": True, "stored": len(body["blocks"])}
    bu.read_mix = lambda: MIX
    assert bu.main([f.name, "--dry"]) == 0 and called == []
    assert bu.main([f.name]) == 0 and len(called) == 1 and len(called[0]["blocks"]) == 3


def test_sends_in_parts_and_ends_red_when_the_stored_counts_cant_be_read():
    import json
    import tempfile
    many = {"as_of": "2026-11-26", "by_block": {f"IOE{i:05d}": {"I-765": {"counted": 1, "groups": {}}} for i in range(bu.PER_SEND + 5)}}
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(many, f)
    called = []
    bu.send = lambda body: called.append(body) or {"ok": True}

    def broken():
        raise OSError("connection refused")

    bu.read_mix = broken
    assert bu.main([f.name]) == 1
    assert [len(c["blocks"]) for c in called] == [bu.PER_SEND, 5]


if __name__ == "__main__":
    test_each_block_with_forms_and_its_counts()
    test_every_number_only_by_the_site_rule()
    test_paper_blocks_from_the_stored_counts()
    test_dry_run_sends_nothing()
    test_sends_in_parts_and_ends_red_when_the_stored_counts_cant_be_read()
    print("ok")

#!/usr/bin/env python3
"""The pages that print the USCIS sample, as purge_edge.py reads them ({"paths": [...]}), from a load's
sample-figures.json: the blocks list, and each block's page and its numbers page, online and paper lockbox blocks
alike (Nov 29 2026). permtracker-uscis runs it after a
sample load, so Cloudflare drops its copies at once instead of serving the last load's figures for up to 10 minutes.

    python3 scripts/sample_pages.py <sample-figures.json> [--blocks]

`--blocks` leaves the list out, for a block somebody asked for (block-figures.json): the list reads every block's figures,
15 MB of them, and was drawn again for one block about 14 times an hour, with a reader waiting 2 to 15 seconds each time
(Dec 30 2026). It renews itself within the hour, serving the copy it has meanwhile.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_uscis_sample import is_block  # noqa: E402  (the one block rule, convex/lib/receiptBlocks.ts)


LIST = "/uscis-receipt-blocks"


def sample_pages(figures: dict, *, with_list: bool = True) -> list[str]:
    named = {**(figures.get("by_block") or {}), **(figures.get("by_paper_block") or {})}
    blocks = sorted(b for b in named if is_block(str(b)))
    return [LIST] * with_list + [p for b in blocks for p in (f"{LIST}/{b}", f"{LIST}/{b}/numbers")]


def main(argv: list[str]) -> int:
    files = [a for a in argv if a != "--blocks"]
    if len(files) != 1:
        print("usage: sample_pages.py <sample-figures.json> [--blocks]")
        return 2
    with open(files[0]) as f:
        paths = sample_pages(json.load(f), with_list="--blocks" not in argv)
    print(json.dumps({"paths": paths}))
    return 0 if paths else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

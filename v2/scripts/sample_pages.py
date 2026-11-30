#!/usr/bin/env python3
"""The pages that print the USCIS sample, as purge_edge.py reads them ({"paths": [...]}), from a load's
sample-figures.json: the blocks list, and each block's page and its numbers page, online and paper lockbox blocks
alike (Nov 29 2026). permtracker-uscis runs it after a
sample load, so Cloudflare drops its copies at once instead of serving the last load's figures for up to 10 minutes.

    python3 scripts/sample_pages.py <sample-figures.json>
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_uscis_sample import is_block  # noqa: E402  (the one block rule, convex/lib/receiptBlocks.ts)


def sample_pages(figures: dict) -> list[str]:
    named = {**(figures.get("by_block") or {}), **(figures.get("by_paper_block") or {})}
    blocks = sorted(b for b in named if is_block(str(b)))
    return ["/uscis-receipt-blocks"] + [p for b in blocks for p in (f"/uscis-receipt-blocks/{b}", f"/uscis-receipt-blocks/{b}/numbers")]


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: sample_pages.py <sample-figures.json>")
        return 2
    with open(argv[0]) as f:
        print(json.dumps({"paths": sample_pages(json.load(f))}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

#!/usr/bin/env python3
"""Employment-based I-485s apart from the rest, inferred from the receipt numbers (lib_eb_split.py, plan N27 L).

    python3 scripts/test_lib_eb_split.py
"""
from __future__ import annotations

import json
import os
import random
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_eb_split import FLOOR, block_split, eb_split  # noqa: E402

fails: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


def rec(block: int, n: int) -> str:
    return f"IOE{block:05d}{n:05d}"


def package_block(block: int, packages: int, approved_every: int = 2, noise: int = 0, seed: int = 1):
    """A block of online packages: I-485, I-765, I-485J, I-131 in a row, then filings of other kinds between them."""
    rnd = random.Random(seed)
    rows, n = [], 10
    for i in range(packages):
        g = "approved" if i % approved_every == 0 else "waiting"
        rows += [(rec(block, n), "I-485", g), (rec(block, n + 1), "I-765", "waiting"),
                 (rec(block, n + 2), "I-485J", "waiting"), (rec(block, n + 3), "I-131", "waiting")]
        n += 4
        for _ in range(rnd.randint(1, 6)):  # family-based packages and other forms in between, no I-485J
            rows.append((rec(block, n), rnd.choice(["I-485", "I-130", "I-765", "N-400"]), rnd.choice(["approved", "waiting"])))
            n += 1
    for _ in range(noise):  # lone I-485Js with no package around them
        n += 7
        rows.append((rec(block, n), "I-485J", "waiting"))
    return rows


# ---- one block whose packages sit in the usual order ----
rows = package_block(9350, 200)
b = block_split(rows)
check(b["filedWithJ"] == 200, f"200 I-485Js counted ({b['filedWithJ']})")
check(b["paired"] == 200, "each with its I-485 two numbers before and its work permit one before")
check(b["holds"] is True, "the pairing holds here: far above chance")
check(abs(b["approved"]["share"] - 0.5) < 0.08, f"half the paired I-485s approved ({b['approved']})")
check(b["approved"]["low"] <= b["approved"]["share"] <= b["approved"]["high"], "the share sits inside its range")
check(b["i485"] >= 200, "every I-485 in the block is counted for the rest")

# ---- coincidences are taken out, and the range widens with them ----
noisy = block_split(package_block(9351, 200, noise=400))
check(noisy["filedWithJ"] == 600 and noisy["paired"] < 300, "lone I-485Js count but don't pair")
check(noisy["holds"] is True, "a third paired is still far above chance")
clean = block_split(package_block(9352, 200))
check((noisy["approved"]["high"] - noisy["approved"]["low"]) >= (clean["approved"]["high"] - clean["approved"]["low"]) - 1e-9,
      "more coincidences, a range at least as wide")

# ---- a block where the numbers say nothing: never shown ----
rnd = random.Random(3)
scatter = [(rec(9353, n), rnd.choice(["I-485", "I-765", "I-485J", "I-131", "I-130"]), "waiting") for n in range(0, 20000)]
s = block_split(scatter)
check(s["holds"] is False, f"forms in no order: the pairing doesn't hold ({s['paired']} of {s['filedWithJ']}, chance {s['chance']:.2f})")
check(s.get("approved") is None, "and no share is given")
few = block_split(package_block(9354, FLOOR - 1))
check(few["holds"] is False, f"under {FLOOR} paired I-485s: too few to say")

# ---- the whole file: online blocks only, in receipt order, no receipt number out ----
allrows = sorted(package_block(9350, 120) + package_block(9351, 90) + [("LIN2590000001", "I-485J", "waiting")])
out = eb_split(allrows)
check(set(out) == {"IOE09350", "IOE09351"}, "a block a key, online receipts only")
check(not re.search(r"[A-Z]{3}\d{10}", json.dumps(out)), "no receipt number in the result")
check(out["IOE09350"]["filedWithJ"] == 120 and out["IOE09351"]["filedWithJ"] == 90, "each block counted on its own")
edge = block_split([(rec(9355, 99997), "I-485", "approved"), (rec(9355, 99998), "I-765", "waiting"),
                    (rec(9355, 99999), "I-485J", "waiting")])
check(edge["filedWithJ"] == 1 and edge["paired"] == 1, "a package at the block's last numbers still pairs")

if fails:
    print(f"\n{len(fails)} failed")
    sys.exit(1)
print("\nall passed")

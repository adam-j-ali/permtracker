#!/usr/bin/env python3
"""Every USCIS receipt block's counts by form, sent to Convex after a sample load, so the people who follow a block
hear when it moves (convex/blockAlerts.ts, POST /block-update). permtracker-uscis runs it after the load, the page
refresh and the edge purge. Counts only: no receipt number leaves the server.

    python3 scripts/block_update.py <sample-figures.json>          # send
    python3 scripts/block_update.py <sample-figures.json> --dry    # print the body, send nothing

The estimate (sample-figures.json) covers the online blocks. A paper block (Nov 29 2026) is counted from the cases the
load just stored ('uscis_sample_block_mix'), until the estimate reaches paper numbers too. If that read fails the
online blocks still go and the run ends red.
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_sample import block_size, is_block  # noqa: E402

FORM = re.compile(r"^[A-Z]{1,3}-\d{1,4}[A-Z]{0,2}$")
EVERY = 0.9995  # the site's own rule (blockCoverage in src/lib/uscisSample.ts)
# Blocks per POST: each is one mutation in Convex, which reads and writes a few rows a block (convex/blockAlerts.ts).
PER_SEND = 400


def block_body(figures: dict, mix: dict | None = None) -> dict:
    """The update's body: each block's checked count, whether every number is checked, and each form's counts. A block
    the estimate doesn't hold is counted from the stored mix ({block: {form: [[group, status, n], ...]}}), its checked
    count unknown (0) and never every number."""
    blocks = []
    held = set()
    for block, entry in sorted((figures.get("by_block") or {}).items()):
        if not is_block(str(block)) or not isinstance(entry, dict):
            continue
        checked = int(entry.get("_checked") or 0)
        walked = float(entry.get("_walked_share") or 0)
        by_form = {}
        for form, row in entry.items():
            if not FORM.match(form) or not isinstance(row, dict):
                continue
            g = row.get("groups") or {}
            n = lambda k: int((g.get(k) or {}).get("count") or 0)  # noqa: E731
            by_form[form] = {"total": int(row.get("counted") or 0), "approved": n("approved"),
                             "denied": n("denied") + n("revoked"), "rfe": n("rfe"), "waiting": n("waiting")}
        if by_form:
            share = max(walked, min(1.0, checked / block_size(block)))
            blocks.append({"block": block, "every": share >= EVERY, "checked": checked, "byForm": by_form})
            held.add(block)
    for block, forms in sorted((mix or {}).items()):
        if block in held or not is_block(str(block)) or not isinstance(forms, dict):
            continue
        by_form = {}
        for form, rows in forms.items():
            if not FORM.match(form) or not isinstance(rows, list):
                continue
            c = {"total": 0, "approved": 0, "denied": 0, "rfe": 0, "waiting": 0}
            for row in rows:
                if not isinstance(row, list) or len(row) != 3:
                    continue
                grp, n = str(row[0]), int(row[2] or 0)
                c["total"] += n
                key = "denied" if grp in ("denied", "revoked") else grp
                if key in c and key != "total":
                    c[key] += n
            if c["total"]:
                by_form[form] = c
        if by_form:
            blocks.append({"block": block, "every": False, "checked": 0, "byForm": by_form})
    blocks.sort(key=lambda b: b["block"])
    return {"asOf": str(figures.get("as_of") or "")[:10], "blocks": blocks}


def read_mix() -> dict:
    """The stored mix's blocks, as the load just wrote them; raises when it can't be read."""
    from lib_db import Database, read_doc
    doc = read_doc(Database(), "uscis_sample_block_mix") or {}
    return doc.get("by_block") or {}


def convex_site() -> str:
    site = os.environ.get("CONVEX_SITE_URL", "").strip()
    if not site:
        site = os.environ.get("NEXT_PUBLIC_CONVEX_URL", "").strip().replace(".convex.cloud", ".convex.site")
    if not site.startswith("https://"):
        raise SystemExit("CONVEX_SITE_URL (or NEXT_PUBLIC_CONVEX_URL) is not set")
    return site.rstrip("/")


def send(body: dict) -> dict:
    secret = os.environ.get("WATCHED_CASES_SECRET", "").strip()
    if not secret and os.environ.get("WATCHED_CASES_SECRET_FILE"):
        secret = Path(os.environ["WATCHED_CASES_SECRET_FILE"]).read_text().strip()
    if not secret:
        raise SystemExit("WATCHED_CASES_SECRET is not set")
    req = urllib.request.Request(convex_site() + "/block-update", method="POST", data=json.dumps(body).encode(),
                                 headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json",
                                          "User-Agent": "permtracker-blocks/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b"{}")


def main(argv: list[str]) -> int:
    if not argv or len(argv) > 2:
        print("usage: block_update.py <sample-figures.json> [--dry]")
        return 2
    with open(argv[0]) as f:
        figures = json.load(f)
    mix_failed = False
    try:
        mix = read_mix()
    except Exception as exc:  # noqa: BLE001 - any failed read: the online blocks still go, the run ends red
        print(f"the stored block counts couldn't be read, so paper blocks are left out this time: {exc}"[:300])
        mix, mix_failed = {}, True
    body = block_body(figures, mix)
    if not body["asOf"]:
        print("the figures carry no as_of day; nothing sent")
        return 1
    if argv[1:] == ["--dry"]:
        print(json.dumps({"asOf": body["asOf"], "blocks": len(body["blocks"])}))
        return 1 if mix_failed else 0
    stored = scheduled = 0
    ok = True
    for i in range(0, len(body["blocks"]), PER_SEND):
        got = send({"asOf": body["asOf"], "blocks": body["blocks"][i:i + PER_SEND]})
        stored += int(got.get("stored", 0) or 0)
        scheduled += int(got.get("scheduled", 0) or 0)
        ok = ok and bool(got.get("ok"))
    print(f"block update: {stored} blocks stored, {scheduled} with followers")
    return 0 if ok and not mix_failed else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

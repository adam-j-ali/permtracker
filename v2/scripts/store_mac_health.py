#!/usr/bin/env python3
"""Store the owner's Mac's own health check in perm_docs['mac_health'] for the morning report.

The Mac checks its own scheduled jobs every two hours and sends the result here over ssh, on standard input. Only the
fields the morning report reads are kept, each bounded, so the stored document has a known shape and size whatever
arrives. Each job's detail stays on the Mac.

    ssh <server> "sudo -u permtracker bash -c 'set -a; . <env file>; cd <repo>/v2 && python3 scripts/store_mac_health.py'" < health.json
"""
from __future__ import annotations

import json
import sys

MAX_INPUT = 256 * 1024
MAX_LINES = 12
MAX_CHARS = 300


def _lines(value) -> list[str]:
    if not isinstance(value, list):
        return []
    return [v[:MAX_CHARS] for v in value if isinstance(v, str)][:MAX_LINES]


def clean(raw: dict) -> dict:
    """The report's fields from the Mac's health file. A wrong type reads as missing, never as healthy."""
    if not isinstance(raw, dict):
        raise ValueError("the Mac's health check is not a JSON object")
    free = raw.get("free_gb")
    return {
        "at": raw.get("at") if isinstance(raw.get("at"), str) else None,
        "ok": raw.get("ok") is True,
        "problems": _lines(raw.get("problems")),
        "notes": _lines(raw.get("notes")),
        "freeGb": round(float(free), 1) if isinstance(free, (int, float)) and not isinstance(free, bool) else None,
    }


def main() -> int:
    text = sys.stdin.read(MAX_INPUT + 1)
    if len(text) > MAX_INPUT:
        print(f"refused: more than {MAX_INPUT} bytes", file=sys.stderr)
        return 2
    try:
        doc = clean(json.loads(text))
    except ValueError as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2
    from lib_db import Database, read_doc, write_doc  # noqa: PLC0415 - the server's database, only when storing

    db = Database()
    stored = write_doc(db, "mac_health", doc)
    # Read it back: a write that didn't land is a failure here, never a quiet morning report.
    if read_doc(db, "mac_health") != json.loads(stored):
        print("the stored document doesn't read back the same", file=sys.stderr)
        return 1
    print(f"stored: ok={doc['ok']} problems={len(doc['problems'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

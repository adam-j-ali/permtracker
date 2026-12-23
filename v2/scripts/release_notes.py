#!/usr/bin/env python3
"""The morning's release notes, written from what's live: a draft for a person to edit.

It reads the commit the live site serves (the `data-dpl-id` on its homepage), takes the commits since the
commit it read the time before, and prints them under the page each one touched, each as the plain sentence
its commit states. It changes nothing on any server and sends nothing. The commit read is kept in
.planning/release-notes/live.txt, one line a run, so the next morning has its starting point.

    python3 scripts/release_notes.py                     # since the last run
    python3 scripts/release_notes.py --from SHA          # since a commit of your choosing
    python3 scripts/release_notes.py --from A --to B     # between two commits, reading nothing from the site
"""
from __future__ import annotations

import argparse
import pathlib
import re
import subprocess
import sys
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent.parent
SITE = "https://permtracker.app/"
SEEN = REPO / ".planning" / "release-notes" / "live.txt"
# Kinds of commit a visitor can't see.
UNSEEN = ("chore", "ci", "test", "tests", "docs", "refactor", "style", "build", "revert")
APP = "v2/src/app/"
ELSEWHERE = "Across the site, or behind the pages"


def live_commit() -> str:
    req = urllib.request.Request(SITE, headers={"User-Agent": "release-notes"})
    with urllib.request.urlopen(req, timeout=30) as res:
        page = res.read().decode("utf-8", "replace")
    found = re.search(r'data-dpl-id="([0-9a-f]{40})-', page)
    if not found:
        raise SystemExit(f"{SITE} names no commit (no data-dpl-id); give --to yourself")
    return found[1]


def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], check=True, capture_output=True, text=True).stdout


def route_of(path: str) -> str | None:
    """The page a changed file belongs to: the folder under src/app, its route groups dropped. None for the rest."""
    if not path.startswith(APP) or "__tests__" in path or "/api/" in path:
        return None
    parts = path[len(APP):].split("/")[:-1]
    shown = [p for p in parts if not (p.startswith("(") or p.startswith("_"))]
    name = path.rsplit("/", 1)[-1]
    if name not in ("page.tsx", "loading.tsx", "layout.tsx") and not name.endswith("Client.tsx"):
        return None
    return "/" + "/".join(shown)


def sentence(subject: str) -> str | None:
    """A commit's subject as a line a visitor could read; None for a commit a visitor can't see."""
    m = re.match(r"^(\w+)(\([^)]*\))?!?:\s*(.+)$", subject)
    if not m:
        return None
    if m[1].lower() in UNSEEN:
        return None
    words = m[3].strip().rstrip(".")
    return words[:1].upper() + words[1:] + "."


def notes(log: str) -> dict[str, list[str]]:
    """`git log --name-only` text, grouped by page. A commit that touches several pages is under each."""
    grouped: dict[str, list[str]] = {}
    for block in log.split("\x1e"):
        if not block.strip():
            continue
        subject, *files = block.strip().split("\n")
        line = sentence(subject)
        if not line:
            continue
        for page in sorted({r for f in files if (r := route_of(f))}) or [ELSEWHERE]:
            if line not in grouped.setdefault(page, []):
                grouped[page].append(line)
    return grouped


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="start", help="the commit to start after")
    ap.add_argument("--to", dest="end", help="the commit to end at (default: the live one)")
    args = ap.parse_args()
    end = args.end or live_commit()
    seen = SEEN.read_text().split() if SEEN.exists() else []
    start = args.start or next((s for s in reversed(seen) if s != end), None)
    if args.end is None and (not seen or seen[-1] != end):
        SEEN.parent.mkdir(parents=True, exist_ok=True)
        with SEEN.open("a") as f:
            f.write(end + "\n")
    if not start:
        print(f"Noted {end[:9]} as what's live. Run again after the next release, or give --from.")
        return 0
    grouped = notes(git("log", "--no-merges", "--reverse", "--name-only", "--format=%x1e%s", f"{start}..{end}"))
    print(f"Live changes from {start[:9]} to {end[:9]}\n")
    if not grouped:
        print("No change a visitor would see.")
        return 0
    for page in sorted(grouped, key=lambda p: (p == ELSEWHERE, p)):
        print(page)
        for line in grouped[page]:
            print(f"  - {line}")
        print()
    return 0


if __name__ == "__main__":
    sys.exit(main())

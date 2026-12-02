#!/usr/bin/env python3
"""The daily federal reads refresh their pages even when another step of the run failed.

processing-times-ingest.yml runs a dozen sources one after another, each step carrying on past the one before
(`always()`), and its last step turns the run red when any of them failed. A refresh step written without `always()`
gets GitHub's default, `success()`, and skips whenever any earlier source had a bad day: DOL's new figure sat in the
database while every page kept the old one for a day (found Dec 2 2026). Each step here that asks the site to rebuild
pages must run after a failed step too, and the run must still end red.

    python3 scripts/test_refresh_after_failure.py
"""
from __future__ import annotations

import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent.parent
WORKFLOW = REPO / ".github" / "workflows" / "processing-times-ingest.yml"

FAILS: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + label + ("" if ok else f": {detail}"))
    if not ok:
        FAILS.append(label)


def steps(text: str) -> list[dict[str, str]]:
    """Each step's name, its `if:` and its whole text, in order."""
    out = []
    for block in re.split(r"\n(?=      - (?:name|uses):)", text):
        name = re.search(r"^      - name: (.+)$", block, re.M)
        cond = re.search(r"^        if: (.+)$", block, re.M)
        out.append({"name": name.group(1).strip() if name else "", "if": cond.group(1).strip() if cond else "",
                    "text": block})
    return out


def refreshes(step: dict[str, str]) -> bool:
    """A step that asks the site to rebuild pages: it posts to a refresh route, or its loader does (the secret)."""
    return "/api/revalidate-" in step["text"] or "REVALIDATE_SECRET:" in step["text"]


def main() -> int:
    all_steps = steps(WORKFLOW.read_text())
    asking = [s for s in all_steps if refreshes(s)]
    # Control: the DOL refresh, the bulletin's and the policy page's, and the loaders that refresh their own pages.
    check("the refresh steps are found", len(asking) >= 6 and any(s["name"] == "Expire the DOL pages" for s in asking),
          str([s["name"] for s in asking]))
    for s in asking:
        check(f"{s['name']}: runs after a failed step (always())", s["if"].startswith("always()"), s["if"] or "(no if)")
    last = all_steps[-1]
    check("the run still ends red when a step failed and carried on",
          last["name"] == "Fail the run when a step failed and carried on" and last["if"] == "always()"
          and "exit 1" in last["text"], last["name"])
    print(f"\n{len(FAILS)} failure(s)" if FAILS else "\nall passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""The 221(g) figures are stored only as counts, and only once the policy covers them (load_visa_holds.py)."""
import copy
import datetime as dt
import sys

import lib_reported_summary as summary
import load_visa_holds as lv

failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("ok   " if ok else "FAIL ") + what)
    failures += 0 if ok else 1


def refused(doc) -> bool:
    try:
        lv.checked(doc)
    except lv.Refused:
        return True
    return False


def main() -> int:
    rows = [{"start": "2026-01-05", "approved": f"2026-01-{d}", "seen": "2026-03-01", "visa": "h1b", "post": "hyderabad",
             "reason": "social"} for d in (15, 16, 17, 18, 19, 20)]
    good = summary.hold_view(rows, dt.date(2026, 12, 22))
    check(not refused(good), "the figures as worked out are taken")
    for what, change in (
        ("a person's row beside the figures", lambda d: d.update(rows=rows)),
        ("an extra word in a group", lambda d: d["groups"]["visa"][0].update(sender="x")),
        ("a group under the floor", lambda d: d["groups"]["post"][0].update(people=4)),
        ("shares over too few approvals", lambda d: d["groups"]["post"][0].update(approved=None)),
        ("a name in place of a consulate", lambda d: d["groups"]["post"][0].update(id="Some Person")),
    ):
        bad = copy.deepcopy(good)
        change(bad)
        check(refused(bad), f"refused: {what}")

    check(not lv.policy_live("<p>Telegram groups about green cards</p>"), "today's policy doesn't cover them")
    check(lv.policy_live(f"<p>We also read <b></b>{lv.POLICY_WORDS.replace(' ', chr(10), 1)}, and keep</p>"),
          "the policy with its line does, across a line break and a tag")
    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

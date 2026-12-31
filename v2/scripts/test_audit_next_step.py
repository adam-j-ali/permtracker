#!/usr/bin/env python3
"""audit_all_pages.py flags a page that ends without a next step after its H1, inside <main>.

    python3 scripts/test_audit_next_step.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import audit_all_pages as ap  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, msg: str) -> None:
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        FAILS.append(msg)


STEP = f'<div {ap.NEXT_STEP_MARK}="true"><a href="/x">Next</a></div>'
WITH = f"<main><h1>Title</h1><p>Answer.</p>{STEP}</main>"
WITHOUT = '<main><h1>Title</h1><p>Answer.</p><a href="/x">A link</a></main>'
FOOTER_ONLY = f"<main><h1>Title</h1><p>Answer.</p></main><footer>{STEP}</footer>"
BEFORE_H1 = f"<main>{STEP}<h1>Title</h1></main>"
SIGN_UP = '<main><h1>Title</h1><a href="/signup?side=waiting">Save it</a></main>'
STREAMED = f'<main><h1>Title</h1></main><footer></footer><div hidden id="S:0">{STEP}</div>'
IN_SCRIPT = f"<main><h1>Title</h1><script>x='{ap.NEXT_STEP_MARK}'</script></main>"

check(not ap.missing_next_step("/page", WITH), "a step after the H1 passes")
check(not ap.missing_next_step("/page", SIGN_UP), "a link to sign up is a step")
check(not ap.missing_next_step("/page", STREAMED), "a step streamed in after </main> counts")
check(ap.missing_next_step("/page", WITHOUT), "a plain link is no next step")
check(ap.missing_next_step("/page", FOOTER_ONLY), "a step in the footer doesn't count")
check(ap.missing_next_step("/page", BEFORE_H1), "a step above the H1 doesn't count")
check(ap.missing_next_step("/page", IN_SCRIPT), "the mark inside the page's data doesn't count")
check(ap.missing_next_step("/page", "<h1>Title</h1>"), "a page with no <main> is a finding")
check(not ap.missing_next_step("/privacy", WITHOUT), "an allowed page passes")
check(not ap.missing_next_step("/case-search?programs=perm", WITHOUT), "an allowed page passes with a filter in its address")
check(all(ap.NO_NEXT_STEP.values()), "every allowed page says why")

sys.exit(1 if FAILS else 0)

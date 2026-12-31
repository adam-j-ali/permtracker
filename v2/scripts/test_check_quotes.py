#!/usr/bin/env python3
"""check_quotes.py finds a quotation beside its government link, knows one that's gone, and never calls an unread page gone.

    python3 scripts/test_check_quotes.py
"""
from __future__ import annotations

import contextlib
import io
import pathlib
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import check_quotes as cq

FAILED: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("ok    " if ok else "FAILED  ") + what)
    if not ok:
        FAILED.append(what)


ARTICLE = '''---
title: "A quoted title that's long enough to pass for one"
---
USCIS says its "goal for resolution … is 15 business days" ([Policy Manual](https://www.uscis.gov/pm)).

<Fork ask="Are you past your case inquiry date yet?" then={[{ note: "USCIS won't look into the case until then" }]} />

A rival's page says "we have the best tracker of them all" ([theirs](https://example.com/x)).

Press "Get it" and read ([20 CFR 656.17](https://www.ecfr.gov/current/title-20/part-656/section-656.17#p-656.17(e))) "the employer must place two print advertisements".
'''

with tempfile.TemporaryDirectory() as folder:
    path = pathlib.Path(folder) / "a-guide.mdx"
    path.write_text(ARTICLE)
    found = cq.quotes_in_article(path)
check([q.words for q in found] == ["goal for resolution … is 15 business days", "the employer must place two print advertisements"],
      "only quotations beside a government link: no title, attribute, button or other site's words")
with tempfile.TemporaryDirectory() as folder:
    path = pathlib.Path(folder) / "b.mdx"
    path.write_text('---\ntitle: "x"\n---\nThe steps run "at least 30 days, but no more than 180 days" before filing (§ 656.17(e)(1)(i)).\n')
    check([q.pages for q in cq.quotes_in_article(path)] == [("https://www.law.cornell.edu/cfr/text/20/656.17",)], "a cited rule is asked like a link")
    path.write_text('---\ntitle: "x"\n---\nTwo kinds of document (20 CFR 656.24):\n\n- One.\n- Those "maintained by the employer to support it".\n')
    check([q.pages for q in cq.quotes_in_article(path)] == [("https://www.law.cornell.edu/cfr/text/20/656.24",)], "a list's quote is asked of the page the line above names")
    path.write_text('---\ntitle: "x"\n---\n<ComparisonTable\n  rows={[\n    ["A job order, two print ads and three steps", "§ 656.17 says \\"the job must not be combined\\" there"],\n  ]}\n/>\n')
    check([q.words for q in cq.quotes_in_article(path)] == ["the job must not be combined"], "a table's cells aren't quotations; what a cell quotes is")
check(cq.holds(cq.words_of(b"<p>the <a href='x'>employer</a>'s actual minimum</p>"), "the employer's actual minimum"), "a link inside a word doesn't split it")
check("volume-8-part-o-chapter-5" in " ".join(cq.quotes_in_module(cq.ROOT / "src/lib/uscisWaits.ts")[0].pages), "an address a module imports is read")
check(found[1].pages == ("https://www.law.cornell.edu/cfr/text/20/656.17",), "a section of the eCFR is read at Cornell")

page = cq.words_of("<p>The goal for <b>resolution</b> of service requests is 15&nbsp;business days.</p><script>goal</script>".encode())
check(cq.holds(page, found[0].words), "a quotation stands through markup, capitals and what its dots leave out")
check(not cq.holds(page, "goal for resolution is 30 business days"), "a changed number is a quotation that's gone")
check(all(cq.quotes_in_module(cq.ROOT / m) for m in cq.MODULES), "every module named still holds a quote")
check(len(cq.every_quote()) > 60, "the articles' quotations are found")


def run(answers: dict[str, bytes | Exception]) -> tuple[int, str]:
    def fetch(url: str, **_: object) -> bytes:
        got = answers[url]
        if isinstance(got, Exception):
            raise got
        return got

    cq.fetch, cq.every_quote, cq.time.sleep, sys.argv = fetch, lambda: found, lambda _s: None, ["check_quotes.py"]
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        return cq.main(), out.getvalue()


FILL = b" and so on" * cq.READ_MIN
stands = {"https://www.uscis.gov/pm": b"goal for resolution of a request is 15 business days" + FILL,
          found[1].pages[0]: b"The employer must place two print advertisements." + FILL}
check(run(stands)[0] == 0, "every quote standing is a pass")
code, said = run({**stands, "https://www.uscis.gov/pm": b"requests are answered first in, first out" + FILL})
check(code == 1 and "GONE  a-guide" in said, "a rewritten page is named with the article that quotes it")
code, said = run({**stands, "https://www.uscis.gov/pm": OSError("403")})
check(code == 0 and "1 couldn't be checked" in said and "GONE" not in said, "a page that refuses is unread, never gone")
code, said = run({**stands, "https://www.uscis.gov/pm": b"You need to enable JavaScript to run this app."})
check(code == 0 and "GONE" not in said, "a page drawn by a script is unread, never gone")

print(f"\n{len(FAILED)} failed" if FAILED else "\nall passed")
sys.exit(1 if FAILED else 0)

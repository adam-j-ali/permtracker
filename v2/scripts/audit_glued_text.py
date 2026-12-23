#!/usr/bin/env python3
"""Find glued text in the RENDERED pages, which is the only place it is real.

JSX strips the whitespace between two elements written on separate lines, so
`<a>Blog</a>` and `<a>Tutorials</a>` reach the DOM with nothing between them and
every extractor that walks it reads "BlogTutorials". CSS hides this completely,
because the children are block or flex, so it looks correct in a browser and is
wrong everywhere that matters. Google has printed the glued form verbatim in a
real search listing.

WHY THIS IS NOT A SOURCE-LEVEL CHECK. `no-glued-jsx-text.test.ts` scans source
for `</tag>` then a newline then `<tag>`, and that pattern is blind to four
shapes this project actually uses:

  1. `{items.map(...)}`: the glue is between ARRAY ELEMENTS. There is no
     newline between two tags in the source at all.
  2. `<NavLink>` and other custom components, which are not in any HTML tag list.
  3. `<motion.h1>` renders an <h1>, but the tag name is dotted and lowercase.
  4. `</p>{cond ? (...) : null}<p>`: the next token is `{`, not `<`, and the
     glue only appears in the branch where the conditional renders nothing.

Measured on this repo: the source gate reported clean while 153 real pairs were
being served, including "PrivacyTermsSecurityContact" in the auth footer and
"All2026auditbest-practices" on every content index.

Run against a production server:

    pnpm build && PORT=3100 pnpm start
    python3 scripts/audit_glued_text.py --base http://127.0.0.1:3100

Exit status is 1 when any pair is found.

LIMITATION, stated because it matters: this fetches each page in its DEFAULT
state. A conditional branch that only renders after user input is not exercised.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_sitemap_sample import describe_sampling, sample_by_shape  # noqa: E402
import html
import re
import sys
import urllib.request
from lib_audit import audit_headers, audit_urlopen  # noqa: E402

# Tags whose text an extractor concatenates with its neighbour's.
#
# `ul|ol` added 2026-08-26. Without them `</h3><ul>` never matched, so a
# heading glued to the list beneath it was invisible to this gate - which is
# how "What this can't tell youWhen you will be reached" shipped on a new tool
# page and was found by a reading agent instead. A gate blind to a whole
# shape reports a clean sweep over it.
#
# `div` is deliberately NOT here, and the decision is measured rather than
# assumed. Over six live pages: current 0 findings, +ul|ol 1 (real, on
# /methodology), +ul|ol|div 28 - and the extra 27 are nav and layout
# containers. They are real glue by the textContent standard, but they are
# the "noise count, not a defect count" the repo already booked when it tried
# widening scope to every block container. Re-measure before adding it.
TAGS = "h1|h2|h3|h4|h5|h6|p|span|a|li|dt|dd|strong|b|em|td|th|button|label|ul|ol"
# The opening tag is captured WHOLE, so reading forward starts after it. An
# earlier version captured only its first character and so read `>` or a space
# as the first character every time, and reported a clean sweep over a page with
# fourteen real pairs on it.
BOUNDARY = re.compile(rf"</(?:{TAGS})>(<(?:{TAGS})(?:\s[^>]*)?>)", re.I)
TAG = re.compile(r"<[^>]*>")
WORD = re.compile(r"[A-Za-z0-9]")

# Public pages only. The authenticated app is behind a login and is never
# crawled, so it is deliberately out of scope.
#
# THIS LIST IS A FALLBACK, NOT THE SUBJECT. It covered 21 URLs while the site
# served 298, so the sweep reported "0 glued pairs" over a site with 1,006 of
# them - a checker that cannot see its subject reads exactly like a pass. The
# sitemap is the authority now; this list is only used when the sitemap
# cannot be fetched.
FALLBACK_PAGES = [
    "/", "/today", "/tools/perm-timeline-calculator", "/tools/pwd-calculator",
    "/tools/perm-deadline-calculator", "/uscis-processing-times/i-140",
    "/tools/i485-queue-position", "/tools/green-card-timeline",
    "/blog", "/tutorials", "/guides", "/changelog",
    "/resources", "/faq", "/login", "/signup", "/privacy", "/terms",
    "/security", "/contact",
]

# Asserted present on every page. A sweep that silently stops matching reports
# everything as fixed, so it has to prove it can still see its subject.
CONTROL = "PERM"


def _fetch(url: str) -> str:
    # The audit key exempts this from the per-address limits (lib_audit.py);
    # without it a walk of production can be answered 429 page after page.
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (permtracker glue audit)",
            **audit_headers(),
        },
    )
    with audit_urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def sitemap_paths(base: str) -> list[str]:
    """Every URL the site publishes, which is what "every page" has to mean.

    THE SITEMAP IS AN INDEX, NOT A FLAT LIST, and this function used to stop at
    the first level. `/sitemap.xml` is a <sitemapindex> naming seven children;
    reading only it yields seven `/sitemaps/*.xml` paths and ZERO pages, so the
    sweep scanned three XML documents, found no glued text in them (there is
    none to find), and would have reported a clean bill of health over the whole
    site. It only failed loudly because the control check noticed the pages it
    expected were missing.

    Same defect class as the hand-kept page list this function replaced: the
    gate was looking at the wrong subject, and a wrong subject reads exactly
    like a pass. One level of recursion is the fix, and `<sitemapindex>` in the
    root element is how you tell the two apart -- not the filename, and not the
    presence of <loc>, which both documents have.

    The base is re-attached from the CALLER'S base rather than the sitemap's own
    absolute URLs: locally those point at localhost:3000 (the baseUrl() default)
    regardless of which port the server is on, so following them verbatim
    fetches nothing.
    """
    root = base.rstrip("/")
    try:
        body = _fetch(root + "/sitemap.xml")
    except Exception as exc:  # noqa: BLE001 - the fallback list is scanned, and the run says why
        print(f"sitemap unread: {type(exc).__name__}: {exc}")
        return []

    def paths_in(doc: str) -> list[str]:
        return [
            re.sub(r"^https?://[^/]+", "", loc) or "/"
            for loc in re.findall(r"<loc>(.*?)</loc>", doc)
        ]

    if "<sitemapindex" not in body:
        return paths_in(body)

    out: list[str] = []
    for child in paths_in(body):
        try:
            out.extend(paths_in(_fetch(root + child)))
        except Exception as exc:  # noqa: BLE001 - the other files' pages are still scanned, and the run names this one
            print(f"sitemap file unread, its pages left out: {child} ({type(exc).__name__}: {exc})")
    return out


def glued_pairs(markup: str) -> list[str]:
    """Boundaries where real text abuts real text, with context either side."""
    found = []
    for m in BOUNDARY.finditer(markup):
        before = html.unescape(TAG.sub("", markup[max(0, m.start() - 300):m.start()]))
        after = html.unescape(TAG.sub("", markup[m.end():m.end() + 300]))
        if not before or not after:
            continue
        # Two adjacent icon-only links have no text between them and are fine.
        # Only text touching text is the defect.
        if WORD.search(before[-1]) and WORD.search(after[0]):
            found.append(f"{before.strip()[-40:]}||{after.strip()[:40]}")
    return found


# Garbled sentences: a template that drops a row's label where a noun belongs. Nov 28 2026, the I-765 page:
# "USCIS decided half its with a pending i-485 I-765s within 6.4 months". Two tells, either one enough:
#   a form name lowercased in the text a reader sees ("i-485"; a form is always written "I-485"), never inside an
#   address ("/uscis-processing-times/i-485") or a file name;
#   a date in a file's form (RAW_DAY);
#   "its" straight before a label's opening words ("its with a", "its every other", "its based on").
LOWER_FORM = re.compile(r"(?<![\w/.#=?&-])[in]-\d{2,3}[a-z]?s?(?![\w/.-])")
LABEL_AFTER_ITS = re.compile(r"\bits (?:with a|every other|based on|filed before|from (?:inside|outside))\b", re.I)
# A value that never reached the page: a number the code couldn't compute ("NaN days", "Infinity"), an object printed
# whole, or a field that wasn't there ("undefined"). A defect in the code, so it fails like a garbled sentence.
BROKEN_VALUE = re.compile(r"(?<![\w-])(?:NaN|Infinity|undefined)(?![\w-])|\[object Object\]")
# "Infinity" is also a company's name ("AC Infinity Construction LLC", "Infinity Labs"): beside a capitalised word it's
# the name. An element holding nothing but the word is a number that never came, whatever its label beside it says.
IN_A_NAME = (re.compile(r"[A-Z][\w&.,'\u2019-]* $"), re.compile(r" (?:&|[A-Z])"))
ALONE = re.compile(r">\s*-?Infinity\s*<")
# A date printed the way a file stores it ("as of 2026-12-21"): a reader gets "December 21, 2026". Code samples and typed
# examples keep theirs, and so do a table cell of dates and another site's own words in a <q>, so those are left out first.
RAW_DAY = re.compile(r"(?<![\w./-])20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\w/-])")
CODE = re.compile(r"<(code|pre|kbd|samp|td|th|q|blockquote)\b[\s\S]*?</\1>", re.I)
# A read that failed and the page said so. That's the page working as built while the database was slow, so it's
# counted and named, never a failure: a brief stall during a crawl mustn't hold a release.
FAILED_READ = re.compile(r"couldn['\u2019]t be read")


def failed_reads(markup: str) -> int:
    """How often the text a reader sees says a read failed."""
    return len(FAILED_READ.findall(html.unescape(TAG.sub(" ", markup))))


def garbled_phrases(markup: str) -> list[str]:
    """Sentences a template garbled, or a value that never reached the page, with context, from the text a reader sees."""
    text = html.unescape(TAG.sub(" ", markup))
    text = re.sub(r"\s+", " ", text)
    found = []
    for pattern in (LOWER_FORM, LABEL_AFTER_ITS, BROKEN_VALUE):
        for m in pattern.finditer(text):
            named = IN_A_NAME[0].search(text[:m.start()]) or IN_A_NAME[1].match(text[m.end():])
            if m.group() == "Infinity" and named and not ALONE.search(markup):
                continue
            found.append(text[max(0, m.start() - 40):m.end() + 40].strip())
    prose = re.sub(r"\s+", " ", html.unescape(TAG.sub(" ", CODE.sub(" ", markup))))
    found += [prose[max(0, m.start() - 40):m.end() + 40].strip() for m in RAW_DAY.finditer(prose)]
    return found


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base", default="http://127.0.0.1:3100")
    ap.add_argument(
        "--per-shape",
        type=int,
        default=3,
        help="pages to scan per route template (0 = every URL, slow)",
    )
    ap.add_argument(
        "--sitemap-base",
        default=None,
        help="read the page list from here (the live site) and the pages from --base: a dev server lists none",
    )
    ap.add_argument("--jobs", type=int, default=1, help="pages fetched at once, against a local copy only")
    args = ap.parse_args()

    all_pages = sitemap_paths(args.sitemap_base or args.base) or FALLBACK_PAGES
    if not all_pages:
        raise SystemExit("FATAL: no URLs to scan; the audit can see nothing")
    print(f"urls from   : {'sitemap' if len(all_pages) > len(FALLBACK_PAGES) else 'fallback list'}")

    if args.per_shape > 0:
        pages, sizes = sample_by_shape(all_pages, args.per_shape)
        # Say what was SKIPPED. A sampled run that prints only its own count
        # reads as full coverage, which is the same lie as a silent truncation.
        for line in describe_sampling(sizes, args.per_shape):
            print(line)
    else:
        pages, sizes = all_pages, {}
        print(f"sampled     : no; fetching all {len(all_pages):,} URLs")

    total, garbled, scanned, blind = 0, 0, 0, []
    reads_failed: list[str] = []

    def read(path: str) -> str | Exception:
        try:
            # Through `_fetch`, so every page carries the audit header.
            return _fetch(f"{args.base}{path}")
        except Exception as exc:  # noqa: BLE001 - one bad page must not hide the rest
            return exc

    with ThreadPoolExecutor(max(1, args.jobs)) as pool:
        bodies = list(pool.map(read, pages))
    for path, body in zip(pages, bodies):
        if isinstance(body, Exception):
            print(f"  {path}: FETCH FAILED {body}")
            continue
        scanned += 1
        if CONTROL not in body:
            blind.append(path)
        stripped = re.sub(r"<(script|style)[\s\S]*?</\1>", "", body, flags=re.I)
        hits = glued_pairs(stripped)
        if hits:
            total += len(hits)
            print(f"\n{path}: {len(hits)}")
            for h in hits[:10]:
                print(f"    {h}")
        if failed_reads(stripped):
            reads_failed.append(path)
        bad = garbled_phrases(stripped)
        if bad:
            garbled += len(bad)
            print(f"\n{path}: {len(bad)} garbled")
            for b in bad[:10]:
                print(f"    {b}")

    # Counts before the verdict, so a run that saw nothing cannot read as a pass.
    print(f"\npages scanned   : {scanned}/{len(pages)}")
    # Do not claim the sweep is healthy when it fetched nothing: that line
    # printed "the sweep is not blind" over a run that scanned 0 of 21 pages.
    verdict = "n/a, nothing was scanned" if scanned == 0 else (blind or "none, the sweep is not blind")
    print(f"control missing : {verdict}")
    print(f"glued pairs     : {total}")
    print(f"garbled phrases : {garbled}")
    if reads_failed:
        # A warning only: the page said a read failed, which a slow database causes and a retry clears.
        print(f"reads that failed (warning, not a failure): {len(reads_failed)} page(s): {', '.join(reads_failed[:10])}")
    if scanned == 0 or blind:
        print("FAILED: the sweep could not see its subject.")
        return 1
    return 1 if total or garbled else 0


if __name__ == "__main__":
    sys.exit(main())

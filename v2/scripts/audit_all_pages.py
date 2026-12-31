#!/usr/bin/env python3
"""Audit every public URL: status, title, description, data presence, glue, dates.

Reads the sitemap rather than a hand-kept list, because a page nobody
remembered is exactly the page that breaks. Prints its target and its counts
BEFORE any verdict, and fails loudly when it found nothing to inspect - a
checker that cannot see its subject reads exactly like a pass.

    python3 scripts/audit_all_pages.py --base https://permtracker.app
    python3 scripts/audit_all_pages.py --base http://127.0.0.1:3100 --limit 40

The weekly pass/fail list, a line an address with the fix for each failure, goes to the private .planning folder:

    python3 scripts/audit_all_pages.py --report
"""
from __future__ import annotations

import argparse
import html as html_mod
import functools
import json
from datetime import date
import re
import os
import pathlib
import sys
import time
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_sitemap_sample import describe_sampling, sample_by_shape  # noqa: E402
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from lib_audit import audit_headers, audit_urlopen  # noqa: E402
from lib_days import today_et  # noqa: E402

UA = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
    # The site's own audits send the audit key, which exempts them from the
    # front door's per-address rate limits (lib_audit.py).
    **audit_headers(),
}

# A description past this is truncated mid-sentence in the SERP.
DESC_MAX = 155
# Googlebot reads only the first 2 MB of a page ("When crawling for Google
# Search, Googlebot crawls the first 2MB of a supported file type": Google's
# Googlebot page, updated Feb 3 2026). Flagged at 1.8 MB so a page is caught
# while it still has room. /opt-employers was 3.3 MB on Oct 21 2026.
PAGE_MAX_BYTES = 1_800_000
DESC_MIN = 70


def display_width(s: str) -> int:
    """Characters as a snippet is cut: by width. Google truncates titles and
    descriptions by pixels, and a CJK or Hangul character is full-width, about
    two Latin ones; counted as one, a full Chinese description reads as short."""
    return sum(2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1 for ch in s)
TITLE_MAX = 62

# Pages whose whole job is live figures. If one of these renders its empty
# state, the data pipeline is broken and the page is lying by omission.
#
# Values are REGEXES for the SHAPE of the expected figure, not the figure
# itself. Pinning the literal value means the gate fails every time DOL
# publishes: adding FY2024 moved the occupation median from $139,464 to
# $139,128 and the audit called a correct page broken. A shape still catches
# the thing this is for, which is a page rendering zeros or its empty state,
# and it does not cry wolf once a quarter.
DATA_PAGES = {
    # A five- or six-figure filing count with a thousands separator.
    "/perm-by-state": r"\d{2,3},\d{3}",
    # A six-figure annual wage.
    "/perm-wages": r"\$1\d{2},\d{3}",
    "/perm-employers": r"Microsoft",
    "/perm-attorneys": r"Fragomen",
    # A denial rate printed to two decimals.
    "/perm-denial-risk": r"\d\.\d{2}%",
}
EMPTY_STATE = "aggregates land with the quarterly"


def get(url: str, timeout: int = 30, tries: int = 2) -> tuple[int, str]:
    """Fetch a URL, retrying once on a TRANSPORT failure only.

    A status 0 means the connection never completed, and this sweep runs
    concurrently against a live site, so a blip would read as a dead page. An
    HTTPError is a real answer from the server and is never retried.
    """
    last = (0, "no attempt")
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with audit_urlopen(req, timeout=timeout) as r:
                return r.status, r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            return e.code, ""
        except Exception as e:  # noqa: BLE001
            last = (0, str(e))
            if attempt + 1 < tries:
                time.sleep(1.5)
    return last


def text_of(html: str) -> str:
    """Visible-ish text: drop script/style, unescape the few entities we emit."""
    h = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html, flags=re.S | re.I)
    h = re.sub(r"<[^>]+>", "", h)
    return re.sub(r"\s+", " ", h)



def prose_em_dashes(html: str) -> list[str]:
    """
    Em-dashes used as PROSE punctuation, which house style bans.

    A lone "—" in a table cell is the standard no-value marker and is fine;
    the rule is about the writing tell, not the character, and flagging a null
    marker just teaches people to rule-lawyer the glyph instead of fixing
    sentences. So the test is whether the dash shares a text run with words.

    Working on tag-stripped text cannot tell the two apart (a stripped row
    reads "Software Developers 57,876 — 94.6%"), and requiring no tag beside
    the dash misses prose that spans an inline link. Both were tried. This
    reads the innermost text run instead: everything between the nearest ">"
    before the dash and the nearest "<" after it.
    """
    body = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html, flags=re.S | re.I)
    # Quoted material keeps its own punctuation: /compare quotes rivals' pages word for word (Oct 28
    # 2026, six false findings), and the policy feed shows each document by its own title (<cite>, Dec 7 2026). A
    # quote or a cited title is marked up as one, and its text is blanked here.
    body = re.sub(r"<(q|blockquote|cite)\b[^>]*>.*?</\1>", lambda m: " " * len(m.group(0)), body,
                  flags=re.S | re.I)
    hits: list[str] = []
    for m in re.finditer("\u2014", body):
        left = body.rfind(">", 0, m.start()) + 1
        right = body.find("<", m.end())
        if right == -1:
            right = len(body)
        # A dash inside a tag sits in an attribute (a hover tip quoting the same words), not in prose.
        if body.rfind("<", 0, m.start()) >= left:
            continue
        run = html_mod.unescape(body[left:right])
        # The run is the dash and nothing else: a no-value cell, not prose.
        if run.strip().strip("\u2014").strip() == "":
            continue
        hits.append(re.sub(r"\s+", " ", run).strip()[:80])
    return hits


# A page cached a little before or after its sitemap was built can carry a
# day either side of the sitemap's; more than this and the two disagree.
DATE_SLACK_DAYS = 2
PAGE_DATES_TS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "lib", "pageDates.ts")
PAGE_DATES_JSON = os.path.join(os.path.dirname(PAGE_DATES_TS), "sitemap", "page-dates.json")


@functools.lru_cache(maxsize=1)
def dated_by_code_alone() -> frozenset[str]:
    """The single pages whose day is the day their code last changed: no DATE_SOURCE, and no date of their own."""
    with open(PAGE_DATES_TS, encoding="utf-8") as f:
        ts = f.read()
    with open(PAGE_DATES_JSON, encoding="utf-8") as f:
        pages = json.load(f)
    named = set(re.findall(r'"(/[^"]*)"', ts[ts.index("export const DATE_SOURCE"):]))
    return frozenset(p for p in pages if p not in named)

# Every tag a link preview reads: the Open Graph set (Facebook, WhatsApp, Slack, LinkedIn) and X's card and picture.
SOCIAL_TAGS = ("og:title", "og:description", "og:image", "og:url", "twitter:card", "twitter:image")


def missing_social_tags(html: str) -> list[str]:
    """The link-preview tags a page leaves out, or sends empty."""
    return [tag for tag in SOCIAL_TAGS if not re.search(rf'<meta (?:property|name)="{re.escape(tag)}" content="[^"]+', html)]


# The page's own node: a WebPage or one of schema.org's WebPage kinds (https://schema.org/WebPage, "More specific
# Types"), or an article. /about's is an AboutPage since Nov 21 2026.
PAGE_NODE_TYPES = frozenset({
    "WebPage", "AboutPage", "CheckoutPage", "CollectionPage", "ContactPage", "FAQPage", "ItemPage", "MedicalWebPage",
    "ProfilePage", "QAPage", "RealEstateListing", "SearchResultsPage",
    "Article", "BlogPosting", "TechArticle", "NewsArticle",
})


def page_dates(html: str) -> list[str]:
    """Every dateModified the page's JSON-LD gives for the page itself.

    The page's own node is a WebPage (every page) or an article type (guides,
    posts, changelog). A Dataset's dateModified describes its data, not the
    page, so it isn't read here.
    """
    found: list[str] = []
    for raw in re.findall(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', html, re.S):
        try:
            data = json.loads(html_mod.unescape(raw))
        except ValueError:
            continue
        nodes = data.get("@graph", [data]) if isinstance(data, dict) else data
        for node in nodes if isinstance(nodes, list) else [nodes]:
            if not isinstance(node, dict):
                continue
            kind = node.get("@type")
            kinds = kind if isinstance(kind, list) else [kind]
            if any(k in PAGE_NODE_TYPES for k in kinds):
                d = node.get("dateModified")
                if isinstance(d, str):
                    found.append(d[:10])
    return found


def states_its_date() -> set[str]:
    """The pages whose own heading states their date (STATES_ITS_DATE in lib/pageDates.ts): they carry no other."""
    text = (pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "pageDates.ts").read_text(encoding="utf-8")
    listed = re.search(r"STATES_ITS_DATE[^=]*= new Set\(\[([^\]]*)\]", text)
    if not listed:
        raise RuntimeError("STATES_ITS_DATE isn't in src/lib/pageDates.ts any more")
    return set(re.findall(r'"([^"]+)"', listed.group(1)))


STATES_ITS_DATE = states_its_date()


_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
# How a page says the day its figures run to: a source line's "data through Dec 22, 2026", "as of December 22, 2026".
# "Checked December 22, 2026" isn't here: it's the day a source was read again, which moves while no figure does.
FIGURES_DAY = re.compile(
    r"\b(?:through|as of|counted)(?: on)? (?P<month>[A-Z][a-z]{2,8})\.? (?P<day>\d{1,2}), (?P<year>20\d\d)\b")


def freshest_figure(html: str, today: date) -> str | None:
    """The newest day the page's own words give its figures, today or before (a later one is a deadline or a plan)."""
    days = []
    for m in FIGURES_DAY.finditer(text_of(html)):
        month = m["month"][:3].lower()
        if month not in _MONTHS:
            continue
        try:
            day = date(int(m["year"]), _MONTHS.index(month) + 1, int(m["day"]))
        except ValueError:
            continue
        if day <= today:
            days.append(day)
    return max(days).isoformat() if days else None


def check_dates(path: str, html: str, lastmod: str | None, *, live: bool = False) -> list[str]:
    """The page's day: in its structured data, on the page, and in the sitemap.

    Google shows a date beside a result when the page shows one and its
    structured data says the same; the sitemap's lastmod should agree with
    both (lib/pageDates.ts is where all three come from).
    """
    out: list[str] = []
    modified = page_dates(html)
    if path in STATES_ITS_DATE:
        return [f"{path}: dateModified {max(modified)} beside the date its heading states"] if modified else []
    if not modified:
        return [f"{path}: no dateModified for the page in its structured data"]
    day = max(modified)
    if path != "/" and f'dateTime="{day}"' not in html:
        out.append(f"{path}: dateModified {day} isn't shown on the page")
    if lastmod:
        try:
            gap = abs((date.fromisoformat(day) - date.fromisoformat(lastmod[:10])).days)
        except ValueError:
            gap = 0
        if gap > DATE_SLACK_DAYS:
            out.append(f"{path}: page says {day}, sitemap says {lastmod[:10]}")
    # A page's figures newer than its own day (/perm-cases read "Updated December 14" over a count checked that day).
    # An article is dated by its writing, and may print a live figure beside it; a closed day's page is dated the morning
    # its counts settled (updatesDayDate in lib/pageDates.ts), whatever its sources have read since. Both are left out.
    # An employer's page is dated by its own cases (publishedEmployerDate), and its source line says how far the whole
    # site's statuses run (Dec 22 2026: that line held a release over one whose own cases last moved in November).
    own = r"/(guides|blog|changelog|perm-updates|perm-employers(?!/(browse|compare|under-review)))/"
    fresh = None if re.match(own, path) else freshest_figure(html, date.fromisoformat(str(today_et())))
    # On the live site a page dated by its code alone gets no slack: its day never moves, so a figure one day newer today
    # is three days newer soon, and held a release whose own changes were fine (Dec 29 2026).
    slack = 0 if live and path in dated_by_code_alone() else DATE_SLACK_DAYS
    if fresh and (date.fromisoformat(fresh) - date.fromisoformat(day)).days > slack:
        out.append(f"{path}: Updated {day}, but its figures run to {fresh}")
    return out


# The shared parts that offer a reader something to come back for (an alert, a save, a share, the case box, the next
# tool) carry this attribute. Put it on the part, never on a page. A link to sign up is one too (a saved case).
NEXT_STEP_MARK = "data-next-step"
STEP_SIGNS = (NEXT_STEP_MARK, 'href="/signup')

# Pages that are meant to end without one, and why. A key ending in "/" covers every page under it.
NO_NEXT_STEP: dict[str, str] = {
    "/privacy": "a legal page",
    "/terms": "a legal page",
    "/api-terms": "a legal page",
    "/accessibility": "a legal page",
    "/security": "a legal page: how to report a flaw",
    "/status": "it says whether the site is up",
    "/signup": "it is the sign-up form",
    "/case-search": "it is the search",
    "/perm-case-status": "it is the lookup; the result carries the alert",
    "/uscis-case-status": "it is the lookup; the result carries the alert",
    "/contact": "its form is the step",
    "/reviews": "its form is the step",
    "/email-preferences": "its form is the step",
    "/app": "installing the app is the step",
    "/badges": "copying a badge is the step",
    "/open-data": "downloading a file is the step",
    "/press": "written for reporters: the figures and the contact are the step",
}


def allowed_without_next_step(path: str) -> bool:
    page = path.split("?")[0]
    return any(page == key or (key.endswith("/") and page.startswith(key)) for key in NO_NEXT_STEP)


def missing_next_step(path: str, html: str) -> bool:
    """Whether nothing inside <main>, after the H1, offers a next step. Scripts are dropped first: the page's data
    repeats every attribute in text."""
    if allowed_without_next_step(path):
        return False
    body = re.sub(r"<script\b[^>]*>.*?</script>", " ", html, flags=re.S | re.I)
    main = re.search(r"<main\b.*?</main>", body, re.S)
    if not main:
        return True
    inside = main.group(0)
    heading = inside.find("</h1>")
    # A part that waits on a slow read is streamed after </main>, in hidden blocks, and moved into place by the browser.
    streamed = body.find('<div hidden id="S:', main.end())
    after = inside[heading + 1:] + (body[streamed:] if streamed >= 0 else "")
    return not any(sign in after for sign in STEP_SIGNS)


def repeated_heads(heads: dict[str, tuple[str, str]]) -> list[str]:
    """A title or description two addresses share: a search result can't tell them apart, and Google writes its own."""
    out: list[str] = []
    for i, name in enumerate(("title", "description")):
        paths: dict[str, list[str]] = {}
        for path, head in heads.items():
            if head[i]:
                paths.setdefault(head[i], []).append(path)
        for same in paths.values():
            first, *rest = sorted(same)
            out.extend(f"{path}: same {name} as {first}" for path in rest)
    return out


def audit(base: str, path: str, lastmod: str | None = None, heads: dict[str, tuple[str, str]] | None = None) -> list[str]:
    url = base.rstrip("/") + path
    status, html = get(url)
    out: list[str] = []
    if status != 200:
        return [f"{path}: HTTP {status}"]
    width = display_width
    size = len(html.encode("utf-8"))
    if size > PAGE_MAX_BYTES:
        out.append(f"{path}: page is {size / 1e6:.1f} MB; Googlebot reads only the first 2 MB")

    out.extend(check_dates(path, html, lastmod, live="127.0.0.1" not in base and "localhost" not in base))
    out.extend(f"{path}: no {tag}" for tag in missing_social_tags(html))

    m = re.search(r"<title>(.*?)</title>", html, re.S)
    title = html_mod.unescape(m.group(1)).strip() if m else ""
    if heads is not None:
        heads[path] = (title, "")
    if not title:
        out.append(f"{path}: no <title>")
    elif width(title) > TITLE_MAX + 20:  # the " | PERM Tracker" suffix is free
        out.append(f"{path}: title {width(title)} wide")

    # Capture the opening quote and backreference it: a negated class that
    # excludes the apostrophe truncates our own contraction-heavy copy.
    d = re.search(r'<meta name="description" content=(["\'])(.*?)\1', html, re.S)
    if not d:
        out.append(f"{path}: no meta description")
    else:
        # Decode first: the raw attribute carries &#x27; for every apostrophe,
        # six characters where the reader and Google see one.
        desc = html_mod.unescape(d.group(2)).strip()
        if heads is not None:
            heads[path] = (title, desc)
        if width(desc) > DESC_MAX:
            out.append(f"{path}: description {width(desc)} wide (>{DESC_MAX})")
        elif width(desc) < DESC_MIN:
            out.append(f"{path}: description only {width(desc)} wide")

    if not re.search(r"<h1[^>]*>", html):
        out.append(f"{path}: no <h1>")
    elif len(re.findall(r"<h1[^>]*>", html)) > 1:
        out.append(f"{path}: {len(re.findall(r'<h1[^>]*>', html))} <h1> elements")

    if not re.search(r'rel="canonical"', html):
        out.append(f"{path}: no canonical")

    # House style bans the em-dash in visible copy. Checked on the rendered
    # page rather than in source, because source carries them in comments and
    # generated strings, and only what a reader sees is the violation.
    for hit in prose_em_dashes(html):
        out.append(f"{path}: em-dash in prose -> '{hit}'")

    if missing_next_step(path, html):
        out.append(f"{path}: no next step after its H1")

    if path in DATA_PAGES:
        if EMPTY_STATE in html:
            out.append(f"{path}: RENDERING ITS EMPTY STATE - data pipeline broken")
        # Case-insensitive: DOL prints whatever the filer typed, so the display
        # name for a merged entity is often all caps.
        elif not re.search(DATA_PAGES[path], html, re.I):
            out.append(
                f"{path}: no live figure matching {DATA_PAGES[path]!r}"
            )

    return out


# What to do about each finding `audit` prints, by the words it prints.
FIXES: tuple[tuple[str, str], ...] = (
    (r"^HTTP 0", "the connection failed twice; load it by hand, then check the server and its tunnel"),
    (r"^HTTP 404", "restore the page, redirect its address, or take it out of the sitemap"),
    (r"^HTTP ", "read the server's log for this address and fix the error"),
    (r"^page is ", "cut the page's weight: fewer rows per page, or smaller props"),
    (r"but its figures run to", "name the figures' source for the route in DATE_SOURCE (lib/pageDates.ts)"),
    (r"dateModified|sitemap says", "set the page's one date in lib/pageDates.ts (scripts/page_dates.mjs) and show it"),
    (r"^no (og|twitter):", "name the page's social card through withSocialCard"),
    (r"^no <title>", "give the page a title in its metadata"),
    (r"^same ", "give each page its own title and description"),
    (r"^title ", "shorten the title to 60 characters with the brand"),
    (r"description", f"write a meta description of {DESC_MIN} to {DESC_MAX} characters"),
    (r"<h1", "give the page exactly one h1"),
    (r"^no next step", "end the answer with a shared next step (NextTool or an alert), or list the page in NO_NEXT_STEP"),
    (r"^no canonical", "add alternates.canonical to the page's metadata"),
    (r"^em-dash", "rewrite the sentence without the dash"),
    (r"EMPTY STATE|no live figure", "check the data read behind the page and its ingest, then revalidate it"),
)


def fix_for(problem: str) -> str:
    return next((fix for pattern, fix in FIXES if re.search(pattern, problem)), "read the finding and fix the page")


def report_lines(results: list[tuple[str, list[str]]]) -> list[str]:
    """One line an address, failures first: PASS, or FAIL with each problem and its fix."""
    lines: list[str] = []
    for path, found in sorted(results, key=lambda r: (not r[1], r[0])):
        problems = [f.removeprefix(f"{path}: ") for f in found]
        lines.append(f"- FAIL {path}: " + "; ".join(f"{p} (fix: {fix_for(p)})" for p in problems) if problems else f"- PASS {path}")
    return lines


def write_report(out: str, base: str, results: list[tuple[str, list[str]]]) -> None:
    failed = sum(1 for _, found in results if found)
    day = today_et().isoformat()
    head = f"# Site audit, {day}: {len(results) - failed} pass, {failed} fail ({base})\n\n"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(head + "\n".join(report_lines(results)) + "\n")


def url_lastmods(xml: str) -> dict[str, str]:
    """Each <url>'s path and its <lastmod>, from one sitemap file."""
    out: dict[str, str] = {}
    for block in re.findall(r"<url>(.*?)</url>", xml, re.S):
        loc = re.search(r"<loc>(.*?)</loc>", block)
        mod = re.search(r"<lastmod>(.*?)</lastmod>", block)
        if loc and mod:
            out[re.sub(r"^https?://[^/]+", "", loc.group(1)) or "/"] = mod.group(1)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://permtracker.app")
    ap.add_argument("--limit", type=int, default=0, help="audit only the first N URLs")
    ap.add_argument(
        "--per-shape",
        type=int,
        default=3,
        help="URLs to audit per route template (0 = every URL, slow)",
    )
    ap.add_argument(
        "--report",
        nargs="?",
        const="",
        default=None,
        help="also write the pass/fail list; with no path, ../.planning/site-audit-<day>.md",
    )
    args = ap.parse_args()

    print(f"target        : {args.base}")
    status, sm = get(args.base.rstrip("/") + "/sitemap.xml")
    if status != 200:
        sys.exit(f"FATAL: sitemap.xml returned {status}; nothing to audit")

    # /sitemap.xml is a sitemap index: its <loc> values are child sitemaps, not
    # pages, so they are followed.
    lastmods: dict[str, str] = {}
    if "<sitemapindex" in sm:
        children = re.findall(r"<loc>(.*?)</loc>", sm)
        print(f"sitemap index : {len(children)} child sitemaps")
        locs = []
        for child in children:
            # get() takes a FULL url. Re-hosting onto --base so a staging run
            # follows staging's own children rather than production's.
            child_url = args.base.rstrip("/") + (re.sub(r"^https?://[^/]+", "", child) or "/")
            cs, cbody = get(child_url)
            if cs != 200:
                # Print the BODY on failure: get() returns the exception text
                # there when it could not connect at all, and a bare status of
                # 0 says nothing about why.
                sys.exit(f"FATAL: child sitemap {child_url} returned {cs}: {cbody[:200]}")
            found = re.findall(r"<loc>(.*?)</loc>", cbody)
            print(f"  {child.rsplit('/', 1)[-1]:24s} {len(found):>6,} urls")
            locs.extend(found)
            lastmods.update(url_lastmods(cbody))
    else:
        locs = re.findall(r"<loc>(.*?)</loc>", sm)
        lastmods.update(url_lastmods(sm))

    paths = []
    for loc in locs:
        p = re.sub(r"^https?://[^/]+", "", loc) or "/"
        paths.append(p)
    if not paths:
        sys.exit("FATAL: sitemap parsed to zero URLs; the audit can see nothing")
    print(f"urls in sitemap: {len(locs)}")
    # Sample by template, not by position: the sitemap lists thousands of
    # employer URLs first, so a positional cut would audit one component many
    # times and every other page not at all.
    if args.per_shape > 0:
        paths, sizes = sample_by_shape(paths, args.per_shape)
        for line in describe_sampling(sizes, args.per_shape):
            print(line)
    if args.limit:
        paths = paths[: args.limit]
    print(f"urls audited   : {len(paths)}")

    findings: list[str] = []
    results: list[tuple[str, list[str]]] = []
    heads: dict[str, tuple[str, str]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for path, res in zip(paths, pool.map(lambda p: audit(args.base, p, lastmods.get(p), heads), paths)):
            results.append((path, res))
            findings.extend(res)
    for line in repeated_heads(heads):
        findings.append(line)
        next(res for path, res in results if line.startswith(f"{path}: ")).append(line)

    if args.report is not None:
        planning = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".planning")
        out = args.report or os.path.normpath(os.path.join(planning, f"site-audit-{today_et().isoformat()}.md"))
        write_report(out, args.base, results)
        print(f"report         : {out}")

    print(f"findings       : {len(findings)}\n")
    for f in sorted(findings):
        print("  " + f)
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())

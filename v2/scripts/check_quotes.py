#!/usr/bin/env python3
"""Whether each sentence we quote from a government page is still on that page.

An agency can rewrite a page we quote: on December 29, 2026 USCIS dropped its goal of answering a request in 15 business
days from its Policy Manual, and three of our pages went on quoting it. This reads every quotation in the articles and
guides that stands in a paragraph with a government link, and the quotes a few modules hold beside their source, and asks
the page itself.

    python3 scripts/check_quotes.py                 every quote; exit 1 when one is gone
    python3 scripts/check_quotes.py --only uscis    the pages whose address holds this
    python3 scripts/check_quotes.py --list          what would be read, asking nothing

A page that can't be read is named and is never a quote that's gone. Quotes are matched on their words alone: capitals,
punctuation, spacing and what "..." or [square brackets] stand for don't count.
"""
from __future__ import annotations

import argparse
import html
import io
import pathlib
import re
import sys
import time
import urllib.parse
from collections import defaultdict
from typing import NamedTuple

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from lib_gov_data import USCIS_CRAWL_DELAY_S, RobotsDisallowed, fetch, log  # noqa: E402

#: Hosts whose words we quote as a rule or a promise.
GOVERNMENT = re.compile(r"\.gov(?:/|$)|law\.cornell\.edu|govinfo\.gov", re.IGNORECASE)
#: Modules that hold a quote (`quote: "…"`) beside the page it came from.
MODULES = ("src/lib/uscisWaits.ts", "src/lib/visaClasses.ts", "src/lib/o1Posted.ts", "src/lib/niwTime.ts")
#: A quotation worth checking: a few words of a sentence, never a button's or a status's name.
WORDS_MIN = 5
PAUSE_S = 3.0

_LINK = re.compile(r"(?<!!)\[[^\]]*\]\((https?://[^)\s]+)\)")
_URL = re.compile(r"https?://[^\s\"'`)]+")
#: Every pair of quotation marks in turn, so a short one (a button's name) can't lend its closing mark to the next.
_QUOTED = re.compile(r"[“\"]([^”\"]*)[”\"]")
#: A component's own attributes and object keys hold quoted strings that aren't quotations.
_ATTRIBUTE = re.compile(r"\b\w+=\"[^\"]*\"|\b\w+=\{[^{}]*\}|\b\w+: \"(?:[^\"\\]|\\.)*\"")


class Quote(NamedTuple):
    where: str
    words: str
    pages: tuple[str, ...]


def plain(text: str) -> str:
    """The words alone, in small letters, one space between."""
    return " ".join(re.findall(r"[a-z0-9$%]+", html.unescape(text).lower().replace("’", "").replace("'", "")))


def parts_of(quote: str) -> list[str]:
    """What a quotation holds word for word: its pieces around "..." and [inserted words]."""
    return [p for p in (plain(x) for x in re.split(r"\.\.\.|…|\[[^\]]*\]", quote)) if p]


def page_of(url: str) -> str:
    """The address asked for a link: the eCFR's pages draw themselves by script, so a section is read at Cornell."""
    bare = urllib.parse.urldefrag(url)[0]
    cfr = re.search(r"ecfr\.gov/.*title-(\d+)/.*section-([\d.]+[a-z]?)", bare)
    return f"https://www.law.cornell.edu/cfr/text/{cfr[1]}/{cfr[2]}" if cfr else bare


def quotes_in_article(path: pathlib.Path) -> list[Quote]:
    body = path.read_text().split("---", 2)[-1]
    found = []
    for paragraph in re.split(r"\n\s*\n|\n(?=[-*\d] )", body):
        links = tuple(dict.fromkeys(page_of(u) for u in _LINK.findall(paragraph) if GOVERNMENT.search(u)))
        if not links:
            continue
        bare = _ATTRIBUTE.sub(" ", _LINK.sub(lambda m: m[0].split("](")[0], paragraph))
        found += [Quote(path.stem, " ".join(q.split()), links) for q in _QUOTED.findall(bare) if len(plain(q).split()) >= WORDS_MIN]
    return found


def quotes_in_module(path: pathlib.Path) -> list[Quote]:
    source = path.read_text()
    own = [u for u in _URL.findall(source) if GOVERNMENT.search(u)]
    if "PREMIUM_PAGE_SOURCE" in source:
        own.append("https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing")
    links = tuple(dict.fromkeys(page_of(u) for u in own))
    return [Quote(path.stem, q, links) for q in re.findall(r"\bquote:\s*\"([^\"]+)\"", source)]


def every_quote() -> list[Quote]:
    articles = sorted((ROOT / "content").rglob("*.mdx"))
    return [q for p in articles for q in quotes_in_article(p)] + [q for m in MODULES for q in quotes_in_module(ROOT / m)]


def words_of(data: bytes) -> str:
    """A page's or a PDF's words."""
    if data[:5] == b"%PDF-":
        from pypdf import PdfReader  # only a PDF needs it

        return plain(" ".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(data)).pages))
    page = re.sub(r"<(script|style)\b[\s\S]*?</\1>", " ", data.decode("utf-8", "replace"))
    return plain(re.sub(r"<[^>]+>", " ", page))


def holds(page: str, quote: str) -> bool:
    return all(part in page for part in parts_of(quote))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default="", help="read only the pages whose address holds this")
    ap.add_argument("--list", action="store_true", help="print what would be read")
    args = ap.parse_args()
    quotes = [q for q in every_quote() if any(args.only in p for p in q.pages)]
    wanted = list(dict.fromkeys(p for q in quotes for p in q.pages))
    log(f"{len(quotes)} quotes from {len(wanted)} pages")
    if args.list:
        for p in wanted:
            log(f"  {p}")
        return 0
    held: dict[str, str] = {}
    unread: dict[str, str] = {}
    last: dict[str, float] = defaultdict(float)
    for url in sorted(wanted):
        host = urllib.parse.urlsplit(url).netloc
        wait = USCIS_CRAWL_DELAY_S if host.endswith("uscis.gov") else PAUSE_S
        time.sleep(max(0.0, last[host] + wait - time.monotonic()))
        try:
            held[url] = words_of(fetch(url, attempts=2, timeout=60))
        except (RobotsDisallowed, OSError, ValueError) as exc:
            unread[url] = f"{type(exc).__name__}: {exc}"[:120]
        last[host] = time.monotonic()
    gone = [q for q in quotes if not any(p in held and holds(held[p], q.words) for p in q.pages)]
    missing = [q for q in gone if all(p in held for p in q.pages)]
    for q in missing:
        log(f"GONE  {q.where}: \"{q.words}\"\n      {' '.join(q.pages)}")
    for q in gone:
        if q not in missing:
            log(f"unread  {q.where}: \"{q.words[:80]}\"  {' '.join(p for p in q.pages if p in unread)}")
    for url, why in unread.items():
        log(f"couldn't read {url}  {why}")
    log(f"{len(quotes) - len(gone)} of {len(quotes)} quotes stand, {len(missing)} are gone, {len(gone) - len(missing)} couldn't be checked")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())

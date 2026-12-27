"""A US embassy or consulate written any way ("Mumbai", "U.S. Consulate Ciudad Juarez, Mexico", "Ciudad Juárez"), as
the key the site's consulate pages use (`postSlug` in convex/lib/consularReport.ts), or None when it can't be told.

The known keys are the posts in scripts/data/consular_posts.json, the site's one list (src/lib/consular/postCountries.ts
reads it too). A name that isn't one of them gives None, never a near guess.
"""
from __future__ import annotations

import functools
import json
import os
import re
import unicodedata

POSTS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "consular_posts.json")
# Words that say "an embassy" or where it is, never which one.
NOISE = re.compile(r"\b(u s|us|united states|american|embassy|consulate|general|in|the|of|at|post)\b")
ALIASES = {"juarez": "ciudad-juarez", "cuidad juarez": "ciudad-juarez", "cdj": "ciudad-juarez",
           "ho chi minh": "ho-chi-minh-city", "hcmc": "ho-chi-minh-city", "saigon": "ho-chi-minh-city",
           "bombay": "mumbai", "madras": "chennai", "calcutta": "kolkata", "sao paulo": "sao-paulo",
           "rio": "rio-de-janeiro", "santo domingo": "santo-domingo"}


def post_slug(name: str) -> str:
    """The slug convex/lib/consularReport.ts's postSlug makes, before State's other spelling of a post is read (post_page)."""
    t = unicodedata.normalize("NFKD", name or "")
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"\s*\(.*?\)", "", t).lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


@functools.lru_cache(maxsize=1)
def _record() -> dict[str, dict[str, str]]:
    with open(POSTS_FILE, encoding="utf-8") as fh:
        return json.load(fh)


@functools.lru_cache(maxsize=1)
def known_posts() -> frozenset[str]:
    return frozenset(_record()["countries"])


def state_spellings() -> dict[str, str]:
    """Where State's scheduling tool spells a post differently from its issuance tables: its name, folded, to their key."""
    return _record()["stateSpellings"]


def post_page(slug: str) -> str:
    """The address of a post's page, whichever way the post is spelled ("kuwait" is "kuwait-city"): postPage in
    src/lib/consular/postCountries.ts."""
    if slug in known_posts():
        return slug
    return state_spellings().get(slug.replace("-", " "), slug).replace(" ", "-")


@functools.lru_cache(maxsize=1)
def known_countries() -> dict[str, str]:
    """Each country a US immigrant visa post sits in, by every name the list gives it (lower case), as its first name.
    A second name never takes a country's own name: "Hong Kong, China" leaves China as China."""
    names = post_countries().values()
    out = {n[0].lower(): n[0] for n in names}
    for n in names:
        for other in n[1:]:
            out.setdefault(other.lower(), n[0])
    return out


@functools.lru_cache(maxsize=1)
def post_countries() -> dict[str, tuple[str, ...]]:
    """Each post's key and every name the list gives its country, its first name first ("rangoon": Burma, Myanmar)."""
    return {k: tuple(n.strip() for n in v.split(",")) for k, v in _record()["countries"].items()}


def post_key(text: str | None) -> str | None:
    """The site's key for a post as a person wrote it, or None."""
    if not text or not text.strip():
        return None
    posts = known_posts()
    candidates = [text, *re.split(r"[,/;]| - ", text)]
    for c in candidates:
        words = post_slug(c).replace("-", " ")
        for form in (words, NOISE.sub(" ", words)):
            form = re.sub(r"\s+", " ", form).strip()
            if not form:
                continue
            if form in ALIASES and ALIASES[form] in posts:
                return ALIASES[form]
            slug = post_page(form.replace(" ", "-"))
            if slug in posts:
                return slug
    return None

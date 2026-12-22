"""Entity slugs: the URL path every employer, law firm and occupation page uses.

The rules must match src/lib/entitySlug.ts exactly. A slug computed differently
here than in the app is a detail page that 404s from its own index, so the
rules are duplicated on purpose and held together by a shared test fixture
rather than imported across the language boundary.
"""
from __future__ import annotations

import re

SLUG_MAX_LEN = 60


def slugify(raw: str | None) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (raw or "").lower())
    s = re.sub(r"-+", "-", s).strip("-")[:SLUG_MAX_LEN]
    return s.rstrip("-")


def with_unique_slugs(items: list[dict], name_of) -> list[tuple[str, dict]]:
    """Mirrors withUniqueSlugs in src/lib/entitySlug.ts, including the order."""
    seen: dict[str, int] = {}
    out = []
    for item in items:
        base = slugify(name_of(item)) or "entity"
        n = seen.get(base, 0)
        seen[base] = n + 1
        out.append((base if n == 0 else f"{base}-{n + 1}", item))
    return out


def plan_sticky_slugs(items: list, name_of, prior: dict[str, str],
                      key_of=None, merge_of=None,
                      prior_merge: dict[str, str] | None = None,
                      retired: set[str] | None = None,
                      held: set[str] | None = None) -> tuple[list[tuple[str, object]], list[str]]:
    """Assign slugs so that an entity keeps the slug it already has.

    `prior` maps an entity's identity key to the slug it holds in the live
    table; `key_of` derives that key from an item and defaults to its name.
    Occupations need the SOC code in the key: dozens of titles belong to two
    codes each ("Managers, All Other"), and keying on the title alone made each
    pair swap slugs on every rebuild.

    An item whose key is in `prior` keeps that slug; a newcomer takes the first
    free candidate (`base`, `base-2`, ...) that no prior or newly assigned slug
    holds. Every prior slug stays reserved even when its owner is gone, so a
    newcomer can never inherit another entity's URL and the links Google holds.

    A page is named by its busiest single spelling, so a new quarter can rename it. `merge_of` gives an item's
    merge key and `prior_merge` maps a merge key to the one prior slug that holds it: an item whose identity is new
    keeps the slug of the prior entity with its merge key, as long as that entity isn't in this run under its own
    identity. Without it the renamed entity moved to `-2` and its own URL redirected (992 pages by Dec 7 2026).

    `held` is every slug of the live table. `prior` gives one slug per identity, so when two live pages are one
    entity today the second is only here, and it must come back as vanished or its address dies unseen.

    `retired` holds addresses that already point at another page (perm_entity_alias): a newcomer never takes one, or
    the old link would open a different entity.

    This exists because with_unique_slugs assigns suffixes in volume order,
    and volume order changes every quarter: `acme` and `acme-2` would swap
    owners when the second firm out-filed the first. Returns (assigned in input
    order, prior slugs nobody kept).
    """
    key_of = key_of or name_of
    reserved = set(prior.values()) | (held or set())
    retired = retired or set()
    present = {key_of(item) for item in items}
    # A prior slug whose own identity is gone this run: only those can pass to a renamed entity.
    orphaned = {slug for ident, slug in prior.items() if ident not in present}
    used: set[str] = set()
    counters: dict[str, int] = {}
    out: list[tuple[str, object]] = []
    for item in items:
        name = name_of(item)
        keep = prior.get(key_of(item))
        if not keep and merge_of is not None and prior_merge:
            heir = prior_merge.get(merge_of(item))
            keep = heir if heir in orphaned else None
        if keep and keep not in used:
            slug = keep
        else:
            base = slugify(name) or "entity"
            n = counters.get(base, 0)
            cand = base if n == 0 else f"{base}-{n + 1}"
            while cand in reserved or cand in used or cand in retired:
                n += 1
                cand = f"{base}-{n + 1}"
            counters[base] = n + 1
            slug = cand
        used.add(slug)
        out.append((slug, item))
    vanished = sorted(reserved - used)
    return out, vanished


def with_aliases(key_slug: dict[str, str], aliases: dict[str, str]) -> dict[str, str]:
    """`key_slug` plus every alias key, pointed at its canonical key's slug.

    `aliases` maps a spelling's key to the key it merged under (the entity build's
    typo and spacing aliases). A case row or an old page carries its OWN spelling's
    key, so without this a merged spelling matched no page: 20 Fragomen cases filed
    under "Bersen Loewy" had no firm link. A key that already holds a page keeps it.
    """
    out = dict(key_slug)
    # A page is named by its busiest single spelling, whose key can be the minority
    # key of its group, so the group's root must point at that page too.
    for key, slug in key_slug.items():
        root = aliases.get(key)
        if root:
            out.setdefault(root, slug)
    for variant, canonical in aliases.items():
        slug = out.get(canonical)
        if slug:
            out.setdefault(variant, slug)
    return out


def plan_aliases(vanished: list[str], prior_key: dict[str, str],
                 key_slug: dict[str, str]) -> tuple[list[tuple[str, str]], list[str]]:
    """Where a vanished slug should redirect: to the busiest entity that now
    holds the same merge key (the spelling was absorbed), or nowhere.

    `prior_key` maps a prior slug to its merge key; `key_slug` maps a merge
    key to the busiest slug assigned this run. Returns (alias pairs
    (old, target), slugs with no target). A slug with no target is an entity
    that disappeared from the source entirely; the writer refuses on those
    unless told the loss is understood, because a page Google holds must not
    404 silently.
    """
    aliases: list[tuple[str, str]] = []
    unresolved: list[str] = []
    for old in vanished:
        target = key_slug.get(prior_key.get(old, ""))
        if target and target != old:
            aliases.append((old, target))
        else:
            unresolved.append(old)
    return aliases, unresolved


# Up to this share of a kind's prior entities may leave DOL's newest file and keep their pages. More reads as a
# change in how names are matched, which must be looked at, so the load refuses.
CARRY_SHARE = 0.01


def carry_vanished(unresolved: list[str], total_prior: int) -> tuple[list[str], list[str]]:
    """(slugs kept with their prior entity row, slugs the load must refuse over). A slug no entity holds this run
    and no alias reaches is an entity whose cases left DOL's newest file (Nov 20 2026: FY2026 Q4 dropped 88
    employers' only cases, denials DOL took back). Its cases stay stored, so its page stays, from its prior row."""
    if not unresolved:
        return [], []
    if len(unresolved) <= max(1, int(total_prior * CARRY_SHARE)):
        return list(unresolved), []
    return [], list(unresolved)

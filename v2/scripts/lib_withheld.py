"""Names withheld from the site at their owner's request: the shared helpers.

The lists themselves are never in this repository (it is public). They live in
two settings, one per kind, in the server's production.env, mirrored to GitHub
secrets for the build and to Convex production; `withhold.py` keeps all three in
step. The format is the one convex/lib/withheldNames.ts parses (read that
header for what a removal does): entries separated by ";", each

    slug|name|label|cases|number|more slugs|more names

with the case numbers and the more-slugs comma-separated and the more-names
separated by "^". The first four fields alone are the format before Nov 5 2026
and still parse. `scripts/fixtures/withheld_format.json` holds the Python and the
TypeScript readers to one reading. A more-name keeps its spacing as printed (Dec 14
2026): the master search leaves a withheld name's rows out by comparing the printed
name exactly, capitals aside (src/lib/search/plan.ts), so "ACME  LAW" with two spaces
is a spelling of its own there.

Nothing here prints a slug, a name or a case number: the deploy runs these
helpers on a public repository's runner, whose logs anyone can read.
"""

from __future__ import annotations

import os
import pathlib
import re
import string
import unicodedata
from dataclasses import dataclass, field, replace
from typing import Callable, Iterable

# The setting each kind's list lives in (WITHHELD_ENV in convex/lib/withheldNames.ts).
SETTINGS = {"employer": "WITHHELD_EMPLOYERS", "firm": "WITHHELD_FIRMS"}
# The highest number each kind has ever used, so a number is never given twice
# even after the entry that held it is removed. Only this tool reads it.
NUMBERS_SETTING = "WITHHELD_NUMBERS"
# Where each kind's pages live (NEUTRAL_BASE).
BASE = {"employer": "/perm-employers", "firm": "/perm-attorneys"}
# perm_entities' kind for each.
ENTITY_KIND = {"employer": "employer", "firm": "attorney"}
DEFAULT_LABEL = {"employer": "Employer", "firm": "Law firm"}

# The neighbour lists on an entity page reach 60 ranks either side, and a
# firm's peer list 400 when it has a state (src/lib/db/entities.ts and the
# firm page), so a withheld entity can appear on any of those.
NEIGHBOUR_REACH = {"employer": 60, "firm": 400}
# Rows per sitemap file (SITEMAP_CHUNK in src/lib/sitemap/build.ts).
SITEMAP_CHUNK = 5000
# Characters a field can't hold: they're the format's own separators, or break the env file.
FORBIDDEN = re.compile(r'[;|^"\n\r]')


@dataclass(frozen=True)
class Entry:
    kind: str
    slug: str
    name: str
    label: str
    cases: tuple[str, ...] = ()
    number: int | None = None
    slugs: tuple[str, ...] = field(default=())
    names: tuple[str, ...] = field(default=())

    def all_slugs(self) -> tuple[str, ...]:
        return _unique((self.slug, *self.slugs))

    def all_names(self) -> tuple[str, ...]:
        return _unique_by((self.name, *self.names), nocase)

    def text(self) -> str:
        more_slugs = ",".join(s for s in self.all_slugs() if s != self.slug)
        more_names = "^".join(n for n in self.all_names() if nocase(n) != nocase(self.name))
        return "|".join([
            self.slug, self.name, self.label, ",".join(self.cases),
            str(self.number) if self.number else "", more_slugs, more_names,
        ])


def _squash(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip())


_ASCII_LOWER = str.maketrans(string.ascii_uppercase, string.ascii_lowercase)


def nocase(s: str) -> str:
    """A printed name as SQLite's NOCASE compares it: ASCII capitals folded, nothing else. Two spellings equal here
    are one to the search's comparison; any other two are two (an accented capital, a second space)."""
    return s.strip().translate(_ASCII_LOWER)


def _unique(xs: Iterable[str]) -> tuple[str, ...]:
    out: list[str] = []
    for x in xs:
        if x and x not in out:
            out.append(x)
    return tuple(out)


def _unique_by(xs: Iterable[str], key: Callable[[str], str]) -> tuple[str, ...]:
    seen: set[str] = set()
    out: list[str] = []
    for x in xs:
        k = key(x)
        if x and k not in seen:
            seen.add(k)
            out.append(x)
    return tuple(out)


def parse(raw: str | None, kind: str = "employer") -> list[Entry]:
    """Entries from one setting's text; a malformed entry is skipped, as the site skips it."""
    out: list[Entry] = []
    for part in (raw or "").split(";"):
        f = [x.strip() for x in part.split("|")]
        f += [""] * (7 - len(f))
        slug, name, label, cases, number, more_slugs, more_names = f[:7]
        if not slug or not name or not label:
            continue
        page = _squash(slug).lower()
        out.append(Entry(
            kind=kind,
            slug=page,
            name=_squash(name),
            label=label,
            cases=_unique(c.strip().upper() for c in cases.split(",") if c.strip()),
            number=int(number) if re.fullmatch(r"\d{1,6}", number) and int(number) > 0 else None,
            slugs=_unique([page, *(_squash(s).lower() for s in more_slugs.split(",") if s.strip())]),
            names=_unique_by([_squash(name), *(n.strip() for n in more_names.split("^") if n.strip())], nocase),
        ))
    return out


def parse_env(env: dict) -> list[Entry]:
    """Both kinds' entries from an environment."""
    return [*parse(env.get(SETTINGS["employer"]), "employer"), *parse(env.get(SETTINGS["firm"]), "firm")]


def render(entries: Iterable[Entry]) -> str:
    return ";".join(e.text() for e in entries)


def render_kinds(entries: Iterable[Entry]) -> dict[str, str]:
    """Each kind's setting text."""
    entries = list(entries)
    return {SETTINGS[k]: render(e for e in entries if e.kind == k) for k in SETTINGS}


def check_fields(e: Entry) -> None:
    """Refuse a field that would break the format; the message names the field, never its value."""
    for label, value in [("slug", e.slug), ("label", e.label), *(("a slug", s) for s in e.all_slugs()),
                         *(("a printed name", n) for n in e.all_names()), *(("a case number", c) for c in e.cases)]:
        if FORBIDDEN.search(value):
            raise ValueError(f"{label} holds one of ; | ^ \" or a line break, which the format can't carry")


def base_label(e: Entry) -> str:
    t = re.sub(r"^(a|an)\s+", "", e.label.strip(), flags=re.I)
    return t[:1].upper() + t[1:]


def shown_label(e: Entry) -> str:
    """'Law firm 3', or the plain label for an entry without a number."""
    return f"{base_label(e)} {e.number}" if e.number else e.label


def neutral_slug(e: Entry) -> str | None:
    if not e.number:
        return None
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", base_label(e).lower())) + f"-{e.number}"


def neutral_path(e: Entry) -> str | None:
    s = neutral_slug(e)
    return f"{BASE[e.kind]}/{s}" if s else None


def neutral_slug_for(kind: str, label: str, number: int) -> str:
    return neutral_slug(Entry(kind, "x", "x", label, number=number)) or ""


def upsert(entries: list[Entry], new: Entry) -> list[Entry]:
    """The list with `new` added, replacing an entry for the same page of the same kind."""
    return [e for e in entries if not (e.kind == new.kind and e.slug == new.slug)] + [new]


def drop(entries: list[Entry], slug: str, kind: str | None = None) -> list[Entry]:
    s = slug.strip().lower()
    return [e for e in entries if not (e.slug == s and (kind is None or e.kind == kind))]


def parse_numbers(raw: str | None) -> dict[str, int]:
    """'employer=4,firm=2' as {kind: highest number used}."""
    out: dict[str, int] = {}
    for part in (raw or "").split(","):
        k, _, v = part.partition("=")
        if k.strip() in SETTINGS and v.strip().isdigit():
            out[k.strip()] = int(v)
    return out


def render_numbers(numbers: dict[str, int]) -> str:
    return ",".join(f"{k}={numbers[k]}" for k in SETTINGS if numbers.get(k))


def next_number(entries: list[Entry], numbers: dict[str, int], kind: str) -> int:
    """The next number for a kind: above every number it has held, so none is reused."""
    held = [e.number for e in entries if e.kind == kind and e.number]
    return max([numbers.get(kind, 0), *held]) + 1


def numbered(entries: list[Entry], numbers: dict[str, int], taken: Callable[[str, str], bool]) -> tuple[list[Entry], dict[str, int]]:
    """Every entry without a number given the next free one, skipping any whose
    neutral slug a real page already uses (`taken(kind, slug)`); the high-water
    marks move past every number given or skipped."""
    marks = dict(numbers)
    for e in entries:
        if e.number:
            marks[e.kind] = max(marks.get(e.kind, 0), e.number)
    out: list[Entry] = []
    for e in entries:
        if e.number:
            out.append(e)
            continue
        n = marks.get(e.kind, 0) + 1
        tries = 0
        while taken(e.kind, neutral_slug_for(e.kind, e.label, n)):
            n += 1
            tries += 1
            if tries > 50:
                raise ValueError("no free neutral page address in 50 numbers; pick another label")
        marks[e.kind] = n
        out.append(replace(e, number=n))
    return out, marks


Query = Callable[[str, list], list[dict]]


def _quiet(q: Query, sql: str, args: list) -> list[dict]:
    """A read that tolerates a table or column this database doesn't hold yet."""
    try:
        return q(sql, args)
    except Exception as exc:  # noqa: BLE001 - only missing tables and columns are tolerated
        if re.search(r"no such (table|column)", str(exc), re.I):
            return []
        raise


def _marks(n: int) -> str:
    return ",".join("?" * n)


def _city_path(city: str, st: str) -> str:
    return "/perm-cities/" + re.sub(r"[^a-z0-9]+", "-", f"{city} {st}".lower()).strip("-")


def _state_slug(code: str) -> str | None:
    # Standard library and this folder's own modules only. A failed import fails the purge, which turns the deploy red:
    # a page that still shows a withheld name is never left to expire on its own.
    from ingest_perm_disclosure import STATE_NAMES
    names = {v: k for k, v in STATE_NAMES.items()}
    name = names.get((code or "").upper())
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") if name else None


def affected_paths(q: Query, e: Entry) -> list[str]:
    """Every public path that showed the entry's name, worked out from the database.

    Its own page under every slug and its neutral page, the A-to-Z page and the
    sitemap file that listed it, the pages ranked near it (their neighbour
    lists), the rankings, and the pages its cases are on: for an employer, its
    law firms', occupations', industries' and cities' pages and its case
    lookups; for a firm, every client employer's page, its occupations', its
    badge and its rankings' state pages.
    """
    kind = e.kind
    base = BASE[kind]
    slugs = list(e.all_slugs())
    paths: set[str] = {f"{base}/{s}" for s in slugs}
    np = neutral_path(e)
    if np:
        paths.add(np)
    first = e.slug[:1]
    if first.isalpha():
        paths.add(f"{base}/browse/{first}")
    ekind = ENTITY_KIND[kind]
    ranks = _quiet(q, "SELECT rank FROM perm_entities WHERE kind = ? AND slug = ?", [ekind, e.slug])
    if ranks and ranks[0].get("rank") is not None:
        rank = int(ranks[0]["rank"])
        paths.add(f"/sitemaps/{ekind}-{(rank - 1) // SITEMAP_CHUNK + 1}.xml")
        reach = NEIGHBOUR_REACH[kind]
        for r in _quiet(q, "SELECT slug FROM perm_entities WHERE kind = ? AND rank BETWEEN ? AND ?",
                        [ekind, max(1, rank - reach), rank + reach]):
            paths.add(f"{base}/{r['slug']}")
    marks = _marks(len(slugs))
    if kind == "employer":
        paths.update({"/perm-employers", "/h1b-employers", "/perm-employers/under-review"})
        cases = list(e.cases)
        cmarks = _marks(len(cases)) or "''"
        rows = _quiet(q,
            f"SELECT attorney_slug, soc_code, naics, worksite_city, state AS st FROM perm_cases "
            f"WHERE employer_slug IN ({marks}) OR case_number IN ({cmarks})", [*slugs, *cases],
        ) + _quiet(q,
            f"SELECT attorney_slug, soc_code, naics, worksite_city, worksite_state AS st FROM pwd_cases "
            f"WHERE employer_slug IN ({marks}) OR case_number IN ({cmarks})", [*slugs, *cases],
        )
        for r in rows:
            if r.get("attorney_slug"):
                paths.add(f"/perm-attorneys/{r['attorney_slug']}")
        for cn in cases:
            paths.add(f"/perm-case-status?case={cn}")
    else:
        paths.update({"/perm-attorneys", "/law-firm-rankings"})
        for s in slugs:
            paths.update({f"/badge/firm/{s}.svg", f"/badge/firm/{s}.light.svg"})
        if np:
            ns = neutral_slug(e)
            paths.update({f"/badge/firm/{ns}.svg", f"/badge/firm/{ns}.light.svg"})
        for r in _quiet(q, f"SELECT DISTINCT state FROM firm_ranks WHERE slug IN ({marks})", slugs):
            st = _state_slug(str(r.get("state") or ""))
            if st:
                paths.add(f"/law-firm-rankings/{st}")
        rows = _quiet(q,
            f"SELECT DISTINCT employer_slug, soc_code, naics, worksite_city, state AS st FROM perm_cases "
            f"WHERE attorney_slug IN ({marks})", slugs,
        )
        for table in ("pwd_cases", "lca_cases", "seasonal_cases"):
            rows += _quiet(q, f"SELECT DISTINCT employer_slug, soc_code FROM {table} WHERE attorney_slug IN ({marks})", slugs)
        for r in rows:
            if r.get("employer_slug"):
                paths.add(f"/perm-employers/{r['employer_slug']}")
    soc_groups: set[str] = set()
    for r in rows:
        if r.get("naics"):
            paths.add(f"/perm-industries/{str(r['naics']).strip()}")
        if r.get("worksite_city") and r.get("st"):
            paths.add(_city_path(str(r["worksite_city"]), str(r["st"])))
        if r.get("soc_code"):
            soc_groups.add(str(r["soc_code"])[:7])
    for g in sorted(soc_groups):
        for o in _quiet(q, "SELECT slug FROM perm_entities WHERE kind = 'occupation' AND code LIKE ?", [g + "%"]):
            paths.add(f"/perm-wages/{o['slug']}")
    return sorted(paths)


# ---------------------------------------------------------------------------
# A builder's view: which withheld entry a printed spelling is
# ---------------------------------------------------------------------------

# Where the server keeps the settings (the web copies read it; the timers that run the builders don't load it).
SERVER_ENV = "/srv/permtracker/app/env/production.env"
# A key shorter than this (spaces out) matches nothing: "abc" would be any company's initials (MIN_KEY in
# convex/lib/withheldNames.ts).
MIN_KEY = 5


def env_entries(env: dict | None = None, path: str = SERVER_ENV) -> list[Entry] | None:
    """Both kinds' entries from the environment, else from the server's settings file; None when neither holds
    either setting (a builder then can't tell, and says so). An empty setting is no setting: a workflow passes a
    secret it can't read as an empty string. Reads nothing it prints."""
    env = dict(os.environ) if env is None else env
    if any(env.get(SETTINGS[k]) for k in SETTINGS):
        return parse_env(env)
    try:
        lines = pathlib.Path(path).read_text().splitlines()
    except OSError:
        return None
    found: dict[str, str] = {}
    for line in lines:
        name, eq, value = line.partition("=")
        value = value.strip().strip('"').strip("'")
        if eq and name.strip() in SETTINGS.values() and value:
            found[name.strip()] = value
    return parse_env(found) if found else None


def _keys(text: str, trade: bool = True) -> list[str]:
    """A spelling's entity keys, whole and spaceless (entity_identity.masker_keys, which also reads a trade name),
    each long enough to identify someone. `trade` is off for an entry's own names."""
    from entity_identity import masker_keys  # standard library only
    return [key for k in masker_keys(text, trade) if len(k.replace(" ", "")) >= MIN_KEY
            for key in (k, "~" + k.replace(" ", ""))]


class Matcher:
    """Which withheld entry of one kind a printed name or a slug is.

    By every slug and name the entry carries, by the alias and page-map slugs that point at one of them
    (`aliases`, read from the database by `matcher_for`), and by entity key, whole or spaceless: the key the
    builders join an older spelling to today's page by, so "The Example Law Group & Co." in a FY2016 file is
    "Example Law Group, PLLC" whatever the list holds. A builder folds such a spelling onto the entry's page, so
    the site's masker (convex/lib/withheldNames.ts) masks it by the page's slug and name; nothing here prints.
    """

    def __init__(self, entries: Iterable[Entry] | None, kind: str, aliases: dict[str, str] | None = None):
        self.known = entries is not None
        self.entries = [e for e in (entries or []) if e.kind == kind]
        self._slug: dict[str, Entry] = {}
        self._name: dict[str, Entry] = {}
        self._key: dict[str, Entry] = {}
        self._seen: dict[tuple, Entry | None] = {}
        for e in self.entries:
            for s in e.all_slugs():
                self._slug.setdefault(s.lower(), e)
                for k in _keys(s.replace("-", " "), trade=False):
                    self._key.setdefault(k, e)
            for n in e.all_names():
                self._name.setdefault(_squash(n).lower(), e)
                for k in _keys(n, trade=False):
                    self._key.setdefault(k, e)
        for alias, target in (aliases or {}).items():
            e = self._slug.get(str(target).lower())
            if e is not None:
                self._slug.setdefault(str(alias).lower(), e)

    def __bool__(self) -> bool:
        return bool(self.entries)

    def entry_for(self, name: str | None = None, slug: str | None = None) -> Entry | None:
        """The entry the slug or the printed name is, or None. Remembered: a builder asks about the same few
        thousand spellings once per group, and each key costs a parse."""
        if not self.entries:
            return None
        asked = (name, slug)
        if asked not in self._seen:
            self._seen[asked] = self._find(name, slug)
        return self._seen[asked]

    def _find(self, name: str | None, slug: str | None) -> Entry | None:
        if slug:
            e = self._slug.get(str(slug).strip().lower())
            if e is not None:
                return e
        if name:
            e = self._name.get(_squash(str(name)).lower())
            if e is not None:
                return e
        for text in (name, str(slug).replace("-", " ") if slug else None):
            if text:
                for k in _keys(str(text)):
                    e = self._key.get(k)
                    if e is not None:
                        return e
        return None

    def page_for(self, name: str | None = None, slug: str | None = None) -> str | None:
        """The withheld entry's page slug for this spelling, or None."""
        e = self.entry_for(name, slug)
        return e.slug if e else None


def matcher_for(q: Query | None, kind: str, env: dict | None = None, path: str = SERVER_ENV,
                log: Callable[[str], None] | None = None) -> Matcher:
    """The matcher a builder uses: the settings (env_entries) and, when `q` is given, the aliases and page-map
    spellings that point at an entry's slugs. Without this kind's own setting (an empty one is none, whatever the
    other holds) it matches nothing, isn't `known`, and `log` hears one line that names no one; the site still masks
    every spelling it knows (convex/lib/withheldNames.ts)."""
    entries = env_entries(env, path)
    mine = [e for e in entries or [] if e.kind == kind]
    if not mine:
        if log:
            log(f"withheld: the {kind} list isn't set here, so no older spelling is folded onto a withheld page")
        return Matcher(None, kind)
    aliases: dict[str, str] = {}
    if q is not None:
        slugs = sorted({s for e in mine for s in e.all_slugs()})
        marks = _marks(len(slugs))
        for r in _quiet(q, f"SELECT slug, target_slug FROM perm_entity_alias WHERE kind = ? AND target_slug IN ({marks})",
                        [ENTITY_KIND[kind], *slugs]):
            aliases[str(r["slug"])] = str(r["target_slug"])
        for r in _quiet(q, f"SELECT source_slug, page_slug FROM {PAGE_MAP[kind]} WHERE page_slug IN ({marks})", slugs):
            aliases[str(r["source_slug"])] = str(r["page_slug"])
    return Matcher(entries, kind, aliases)


def without_crossing_joins(payload: dict, employers: Matcher) -> tuple[dict, int]:
    """The parser's payload with every Rule F join that crosses a withheld name taken back, and how many were.

    A join crosses when its spellings, their legal names and the page they join don't all give the lists' one
    answer, or when a withheld entity's page would be named by a trade-name spelling. Its spellings then keep the
    pages they have without the rule (`tradeJoins`, ingest_perm_disclosure.trade_joins). The parser's output is
    public, so the check is here, where the lists are. Raises ValueError when there are joins and no lists: unknown
    isn't empty.
    """
    from entity_identity import legal_name  # standard library only
    from lib_slugs import slugify
    groups = payload.get("tradeJoins") or []
    if groups and not employers.known:
        raise ValueError(f"the withheld lists aren't set, so {len(groups):,} trade-name joins can't be checked")

    def crosses(group: dict) -> bool:
        held = {employers.page_for(name=n) for s in group["spellings"] for n in (s, legal_name(s))}
        held |= {employers.page_for(name=n, slug=slugify(n)) for n in group["joined"]}
        return len(held) > 1 or (None not in held and any(legal_name(n) != n for n in group["joined"]))

    back = [g for g in groups if crosses(g)]
    if not back:
        return payload, 0
    gone = {n for g in back for n in g["joined"]}
    keys = {k for g in back for k in g["keys"]}
    aliases = {k: v for k, v in payload["keyAliases"]["employer"].items() if k not in keys}
    for g in back:
        aliases.update(g["aliases"])
    rows = [r for r in payload["topEmployers"] if r["name"] not in gone] + [r for g in back for r in g["apart"]]
    return {**payload, "topEmployers": rows,
            "keyAliases": {**payload["keyAliases"], "employer": aliases}}, len(back)


# ---------------------------------------------------------------------------
# What the database knows of one entity: its slugs and every printed spelling
# ---------------------------------------------------------------------------

# Where each kind's name is printed, and the columns that carry it.
NAME_TABLES = {
    "firm": [
        (t, "attorney_name", "attorney_slug")
        for t in ("perm_cases", "perm_cases_history", "pwd_cases", "seasonal_cases", "lca_cases", "lca_cases_history")
    ],
    "employer": [
        (t, "employer_name", "employer_slug")
        for t in ("perm_cases", "perm_cases_history", "pwd_cases", "seasonal_cases", "lca_cases", "lca_cases_history",
                  "perm_case_status", "perm_live_recent", "pwd_case_status", "lca_case_status", "seasonal_case_status")
    ],
}
PAGE_MAP = {"firm": "firm_page_map", "employer": "employer_page_map"}
# An employer's case numbers are gathered only when there are few: a company's
# thousands are caught by its names and slugs, and would swell the setting.
MAX_CASES = 200


@dataclass
class Gathered:
    entry: Entry
    counts: dict[str, int]


def page_exists(q: Query, kind: str, slug: str) -> bool:
    if _quiet(q, "SELECT slug FROM perm_entities WHERE kind = ? AND slug = ?", [ENTITY_KIND[kind], slug]):
        return True
    if kind == "employer":
        for table in ("perm_live_only_index", "employer_other_index"):
            if _quiet(q, f"SELECT slug FROM {table} WHERE slug = ?", [slug]):
                return True
    return False


def slug_taken(q: Query, slug: str) -> bool:
    """Whether any real page or spelling already answers to this slug, of either kind."""
    checks = [
        ("SELECT slug FROM perm_entities WHERE slug = ?", [slug]),
        ("SELECT slug FROM perm_entity_alias WHERE slug = ?", [slug]),
        ("SELECT slug FROM perm_live_only_index WHERE slug = ?", [slug]),
        ("SELECT slug FROM employer_other_index WHERE slug = ?", [slug]),
        ("SELECT source_slug FROM employer_page_map WHERE source_slug = ?", [slug]),
        ("SELECT source_slug FROM firm_page_map WHERE source_slug = ?", [slug]),
    ]
    return any(_quiet(q, sql, args) for sql, args in checks)


def gather(q: Query, kind: str, slug: str, *, name: str | None = None, label: str | None = None,
           cases: Iterable[str] = (), number: int | None = None) -> Gathered:
    """Every slug and printed spelling the database ties to one page, with counts.

    The page slug, its aliases, the spellings the nightly page map assigns it,
    pages sharing its merge key, and the distinct names its rows print in every
    table; for an employer with few cases, their numbers. Raises when no such
    page exists.
    """
    s = slug.strip().lower()
    ekind = ENTITY_KIND[kind]
    if not page_exists(q, kind, s):
        raise LookupError("no page of that kind has that slug")
    head = _quiet(q, "SELECT name, merge_key FROM perm_entities WHERE kind = ? AND slug = ?", [ekind, s])
    slugs: list[str] = [s]
    slugs += [str(r["slug"]) for r in _quiet(q, "SELECT slug FROM perm_entity_alias WHERE kind = ? AND target_slug = ?", [ekind, s])]
    slugs += [str(r["source_slug"]) for r in _quiet(q, f"SELECT source_slug FROM {PAGE_MAP[kind]} WHERE page_slug = ?", [s])]
    merge_key = head[0].get("merge_key") if head else None
    names: list[str] = [name] if name else []
    if head and head[0].get("name"):
        names.append(str(head[0]["name"]))
    if merge_key:
        for r in _quiet(q, "SELECT slug, name FROM perm_entities WHERE kind = ? AND merge_key = ? AND slug <> ?", [ekind, merge_key, s]):
            slugs.append(str(r["slug"]))
            names.append(str(r["name"]))
    slugs = list(_unique(x.lower() for x in slugs))
    counts = {"slugs": len(slugs)}
    marks = _marks(len(slugs))
    rows_total = 0
    for table, ncol, scol in NAME_TABLES[kind]:
        got = _quiet(q, f"SELECT {ncol} AS n, count(*) AS c FROM {table} WHERE {scol} IN ({marks}) GROUP BY {ncol}", slugs)
        names += [str(r["n"]) for r in got if r.get("n")]
        rows_total += sum(int(r.get("c") or 0) for r in got)
    counts["rows"] = rows_total
    found_cases: list[str] = [c.strip().upper() for c in cases if c.strip()]
    if kind == "employer":
        got = _quiet(q, f"SELECT case_number FROM perm_cases WHERE employer_slug IN ({marks}) "
                        f"UNION SELECT case_number FROM pwd_cases WHERE employer_slug IN ({marks}) LIMIT {MAX_CASES + 1}",
                     [*slugs, *slugs])
        if len(got) <= MAX_CASES:
            found_cases += [str(r["case_number"]).upper() for r in got if r.get("case_number")]
    # Each spelling as printed, its spacing kept: the search compares it whole (nocase).
    names_u = _unique_by((n.strip() for n in names if n and n.strip()), nocase)
    if not names_u:
        raise LookupError("the page has no printed name to withhold")
    counts["names"] = len(names_u)
    counts["cases"] = len(_unique(found_cases))
    entry = Entry(
        kind=kind,
        slug=s,
        name=_squash(names_u[0]),
        label=label or DEFAULT_LABEL[kind],
        cases=_unique(found_cases),
        number=number,
        slugs=tuple(slugs),
        names=names_u,
    )
    check_fields(entry)
    return Gathered(entry, counts)


def unlisted_spellings(q: Query, e: Entry) -> int:
    """How many spellings the nightly page map now assigns the page that the entry doesn't list."""
    known = set(e.all_slugs())
    got = _quiet(q, f"SELECT source_slug FROM {PAGE_MAP[e.kind]} WHERE page_slug = ?", [e.slug])
    return sum(1 for r in got if str(r.get("source_slug") or "").lower() not in known)


# ---------------------------------------------------------------------------
# The read layer's own rule, and every spelling in the database it masks
# ---------------------------------------------------------------------------

# FORM_WORDS in convex/lib/withheldNames.ts: words at a name's end that say what kind of company it is.
FORM_WORDS = frozenset({
    "llc", "pllc", "llp", "lllp", "lp", "pc", "pa", "psc", "plc", "apc", "aplc", "alc",
    "inc", "incorporated", "corp", "corporation", "co", "ltd", "limited", "chtd", "chartered",
    "esq", "esquire", "sc",
})
# What JavaScript's trim() and \s take for white space: the masker evens it out before it compares.
_JS_SPACE = "\t\n\v\f\r   " + "".join(map(chr, range(0x2000, 0x200B))) + "    　﻿"
_JS_SPACES = re.compile("[" + re.escape(_JS_SPACE) + "]+")
_MARKS = re.compile("[̀-ͯ]")
_NOT_ALNUM = re.compile("[^a-z0-9]+")


def mask_squash(s: str) -> str:
    """A cell as the masker compares it whole (squash in convex/lib/withheldNames.ts): NFKC, white space evened out,
    lower case."""
    return _JS_SPACES.sub(" ", unicodedata.normalize("NFKC", s).strip(_JS_SPACE)).lower()


def _unaccented(s: str) -> str:
    return _MARKS.sub("", unicodedata.normalize("NFKD", s))


def name_key(s: str) -> str:
    """nameKey in convex/lib/withheldNames.ts: the words alone, a run of single letters as one word ("J. Q." is "jq"),
    form words off the end and a leading "the" off."""
    words = [w for w in _NOT_ALNUM.split(_unaccented(s).lower().replace("&", " and ")) if w]
    joined: list[str] = []
    run = ""
    for w in words:
        if len(w) == 1 and "a" <= w <= "z":
            run += w
            continue
        if run:
            joined.append(run)
        run = ""
        joined.append(w)
    if run:
        joined.append(run)
    while len(joined) > 1 and joined[-1] in FORM_WORDS:
        joined.pop()
    if len(joined) > 1 and joined[0] == "the":
        joined.pop(0)
    return " ".join(joined)


class MaskRule:
    """Which entry of one kind the read layer's masker takes a cell's text for, in a column that is an entity's own (an
    employer's or a firm's name or slug): matchNow in convex/lib/withheldNames.ts, step for step. The exact slug, the
    exact name (case and spacing aside), the name key when the text's first word can start one, and the entity key,
    whole or without its spaces, when its first four letters can start one.

    `scripts/fixtures/withheld_spellings.json` holds the two to one answer (scripts/test_withhold.py and
    src/lib/privacy/__tests__/withheld.test.ts). Unlike Matcher, which folds a builder's older spellings onto a page,
    this one only says what the site already masks, so a list it fills hides nothing the site shows.
    """

    def __init__(self, entries: Iterable[Entry], kind: str):
        from entity_identity import TRADE_WORDS, masker_keys, unslug  # standard library only
        self._unslug = unslug
        self._masker_keys = masker_keys
        self._trade_words = TRADE_WORDS
        self.entries = [e for e in entries if e.kind == kind]
        self._slug: dict[str, Entry] = {}
        self._name: dict[str, Entry] = {}
        self._key: dict[str, Entry] = {}
        self._entity: dict[str, Entry] = {}
        self._tight: dict[str, Entry] = {}
        self._starts: set[str] = set()
        self._tight_starts: set[str] = set()
        for e in self.entries:
            for s in e.all_slugs():
                self._slug.setdefault(mask_squash(s), e)
                self._add_key(name_key(s), e)
            for n in e.all_names():
                self._name.setdefault(mask_squash(n), e)
                self._add_key(name_key(n), e)
        for e in self.entries:
            for s in e.all_slugs():
                self._add_entity(s.replace("-", " "), e)
            for n in e.all_names():
                self._add_entity(n, e)

    def _add_key(self, k: str, e: Entry) -> None:
        if len(k.replace(" ", "")) >= MIN_KEY:
            self._key.setdefault(k, e)
            self._starts.add(k.split(" ")[0])

    def _add_entity(self, text: str, e: Entry) -> None:
        for k in self._masker_keys(text, trade=False):
            tight = k.replace(" ", "")
            if len(tight) < MIN_KEY:
                continue
            self._entity.setdefault(k, e)
            self._tight.setdefault(tight, e)
            self._tight_starts.add(tight[:4])

    def entry_for(self, value: str | None) -> Entry | None:
        """The entry the masker takes this text for, or None."""
        if not self.entries or not value:
            return None
        lower = mask_squash(value)
        if not lower or len(lower) > 300:
            return None
        e = self._slug.get(lower) or self._name.get(lower)
        if e is not None:
            return e
        first = next((w for w in _NOT_ALNUM.split(_unaccented(lower)) if w), None)
        if not first:
            return None
        if first in self._starts or first == "the" or len(first) == 1:
            e = self._key.get(name_key(value))
            if e is not None:
                return e
        flat = _NOT_ALNUM.sub("", lower)
        if (flat[:4] not in self._tight_starts and not (flat.startswith("the") and flat[3:7] in self._tight_starts)
                and not self._trade_words.search(self._unslug(value))):
            return None
        for k in self._masker_keys(value):
            e = self._entity.get(k) or self._tight.get(k.replace(" ", ""))
            if e is not None:
                return e
        return None


def mask_keys(e: Entry) -> set[str]:
    """The keys the masker joins a looser spelling to the entry by (MaskRule): each name's and slug's name key and
    entity key, those long enough to join anything (MIN_KEY)."""
    from entity_identity import masker_keys  # standard library only
    got: set[str] = set()
    for s in e.all_slugs():
        got.update((name_key(s), *masker_keys(s.replace("-", " "), trade=False)))
    for n in e.all_names():
        got.update((name_key(n), *masker_keys(n, trade=False)))
    return {k for k in got if len(k.replace(" ", "")) >= MIN_KEY}


# The master search's own tables and the columns each kind prints there (scripts/build_case_index.py). Its count
# leaves a withheld entity's rows out by the lists alone (src/lib/search/plan.ts withheldTests), while the read drops
# every row the masker's rule takes: a spelling only the rule knows is a row counted and never shown.
INDEX_TABLES = ("case_search", "lca_search")
INDEX_COLUMNS = {"employer": ("employer", "employer_slug"), "firm": ("firm", "firm_slug")}
# The words table's columns that print each kind (TEXT_COLUMNS in build_case_index.py; a firm's slug isn't one).
WORD_COLUMNS = {"employer": "employer employer_slug", "firm": "firm"}
# The most rows one words-table read hands back, and values one slug range: past either, the read is left out and
# counted ("too common to read this way").
WORD_ROWS = 50_000
RANGE_VALUES = 20_000
# A spelling added brings keys of its own, which can take more spellings: the reads go round again, this many times
# at most.
WIDEN_ROUNDS = 4


def _term(w: str) -> str:
    # A short word can be initials the key ran together: "jq" prints as "J. Q." too.
    return f'("{w}" OR "{" ".join(w)}")' if 2 <= len(w) <= 4 and w.isalpha() else f'"{w}"'


def words_queries(e: Entry) -> list[str]:
    """The words-table searches (FTS5) that find every row printing a spelling the rule takes for the entry: each key's
    words ("&" prints none), or a word starting with a key's first word (two words printed as one). The second leaves
    the starting words out, for a first word too common to read that way."""
    words: set[str] = set()
    starts: set[str] = set()
    for k in mask_keys(e):
        ws = [w for w in k.split() if w != "and"]
        if ws:
            words.add("(" + " AND ".join(_term(w) for w in ws) + ")")
        if len(k.split()[0]) >= 3:
            starts.add(f'"{k.split()[0]}" *')
    cols = "{" + WORD_COLUMNS[e.kind] + "}"
    out: list[str] = []
    for parts in (sorted(words | starts), sorted(words)):
        query = f"{cols} : ({' OR '.join(parts)})" if parts else ""
        if query and query not in out:
            out.append(query)
    return out


def slug_prefixes(e: Entry) -> list[str]:
    """Where a slug the rule takes for the entry starts: each key's first word, after "the-" too, and a short one's
    letters apart ("j-q" for "jq"). A range inside another is read once."""
    got: set[str] = set()
    for k in mask_keys(e):
        w = k.split()[0]
        got.update((w, f"the-{w}"))
        if 2 <= len(w) <= 4 and w.isalpha():
            got.add("-".join(w))
    return sorted(p for p in got if not any(o != p and p.startswith(o) for o in got))


def reads_by_index(q: Query, sql: str, args: list, tables: Iterable[str]) -> bool | None:
    """Whether a statement reads `tables` only through an index, from its plan (EXPLAIN QUERY PLAN; a words table's
    search is its own index): None when this database lacks a table or a column it names."""
    try:
        plan = [str(r.get("detail") or "") for r in q("EXPLAIN QUERY PLAN " + sql, args)]
    except Exception as exc:  # noqa: BLE001 - only missing tables and columns are tolerated
        if re.search(r"no such (table|column)", str(exc), re.I):
            return None
        raise
    for line in plan:
        for t in tables:
            m = re.match(rf"SCAN {re.escape(t)}\b(.*)", line)
            if m and not re.search(r"VIRTUAL TABLE INDEX \d+:M", m.group(1)):
                return False
    return True


@dataclass
class Widened:
    entry: Entry
    counts: dict[str, int]


def _read_words(q: Query, e: Entry, names: set[str], slugs: set[str], done: set, counts: dict[str, int]) -> None:
    """The case index's rows its words table finds for the entry's keys: their names and slugs."""
    ncol, scol = INDEX_COLUMNS[e.kind]
    queries = words_queries(e)
    for t in INDEX_TABLES:
        if not queries or (t, *queries) in done:
            continue
        done.add((t, *queries))
        found = f"SELECT rowid FROM {t}_text WHERE {t}_text MATCH ?"
        count_sql = f"SELECT count(*) AS n FROM ({found} LIMIT {WORD_ROWS + 1})"
        read_sql = f"SELECT DISTINCT {ncol} AS n, {scol} AS s FROM {t} WHERE rowid IN ({found})"
        for query in queries:
            plans = [reads_by_index(q, sql, [query], (t, f"{t}_text")) for sql in (count_sql, read_sql)]
            if None in plans:
                break
            if False in plans:
                counts["unread"] += 1
                break
            if int(q(count_sql, [query])[0]["n"]) > WORD_ROWS:
                continue
            for r in q(read_sql, [query]):
                if r.get("n"):
                    names.add(str(r["n"]).strip())
                if r.get("s"):
                    slugs.add(str(r["s"]).strip().lower())
            break
        else:
            counts["wide"] += 1


def _read_slug_ranges(q: Query, e: Entry, slugs: set[str], done: set, counts: dict[str, int]) -> None:
    """Every slug in the case index and the case tables that starts where one the rule takes would, by each slug
    column's own index."""
    places = [(t, INDEX_COLUMNS[e.kind][1]) for t in INDEX_TABLES]
    places += list(dict.fromkeys((t, scol) for t, _, scol in NAME_TABLES[e.kind]))
    for p in slug_prefixes(e):
        hi = p[:-1] + chr(ord(p[-1]) + 1)
        for t, col in places:
            if (t, col, p) in done:
                continue
            done.add((t, col, p))
            sql = f"SELECT DISTINCT {col} AS v FROM {t} WHERE {col} >= ? AND {col} < ? LIMIT {RANGE_VALUES + 1}"
            plan = reads_by_index(q, sql, [p, hi], (t,))
            if plan is None:
                continue
            if not plan:
                counts["unread"] += 1
                continue
            got = q(sql, [p, hi])
            if len(got) > RANGE_VALUES:
                counts["wide"] += 1
                continue
            slugs.update(str(r["v"]).strip().lower() for r in got if r.get("v"))


def _read_names_beside(q: Query, e: Entry, taken: list[str], names: set[str], done: set, counts: dict[str, int]) -> None:
    """The names the case tables print beside slugs the rule takes (only their slugs are indexed)."""
    for t, ncol, scol in NAME_TABLES[e.kind]:
        todo = [s for s in taken if (t, ncol, s) not in done]
        for i in range(0, len(todo), 100):
            part = todo[i:i + 100]
            done.update((t, ncol, s) for s in part)
            sql = f"SELECT DISTINCT {ncol} AS n FROM {t} WHERE {scol} IN ({_marks(len(part))})"
            plan = reads_by_index(q, sql, part, (t,))
            if plan is None:
                break
            if not plan:
                counts["unread"] += 1
                break
            names.update(str(r["n"]).strip() for r in q(sql, part) if r.get("n"))


def school_names(q: Query) -> set[str]:
    """Every school and campus name on the certified school list (scripts/ingest_sevp_schools.py). The table has no
    slug, so a withheld school is found by its printed names alone; a few thousand rows, read whole."""
    sql = "SELECT school AS n FROM sevp_schools UNION SELECT campus FROM sevp_schools"
    if reads_by_index(q, sql, [], ("sevp_schools",)) is None:
        return set()
    return {str(r["n"]).strip() for r in q(sql, []) if r.get("n")}


def _inside(entries: Iterable[Entry]) -> Callable[[str], bool]:
    """Whether a text holds a withheld name inside it, as the masker's scrub finds one (flexName in
    convex/lib/withheldNames.ts): the name's words in order with up to 8 other characters between."""
    patterns: list[re.Pattern] = []
    for n in (n for e in entries for n in e.all_names()):
        words = [w for w in name_key(n).split(" ") if w]
        if len("".join(words)) < MIN_KEY:
            patterns.append(re.compile(rf"\b{re.escape(_unaccented(n))}\b", re.I | re.A))
            continue
        parts = ["[^a-z0-9]{0,3}".join(w) if re.fullmatch(r"[a-z]{2,3}", w) else re.escape(w) for w in words]
        flex, i = parts[0], 1
        while i < len(words):
            if words[i] == "and" and i < len(words) - 1:
                flex += "[^a-z0-9]{1,8}(?:and[^a-z0-9]{1,8})?" + parts[i + 1]
                i += 2
            else:
                flex += "[^a-z0-9]{1,8}" + parts[i]
                i += 1
        patterns.append(re.compile(rf"\b{flex}(?![a-z0-9])", re.I | re.A))
    def found(text: str) -> bool:
        plain = _unaccented(text)
        return any(p.search(plain) for p in patterns)

    return found


def unlisted_school_names(q: Query, entries: Iterable[Entry]) -> int:
    """How many printed school or campus names the site's masker takes for a withheld employer and its list doesn't
    hold yet: the search's counts would still include their rows."""
    mine = [e for e in entries if e.kind == "employer"]
    if not mine:
        return 0
    rule = MaskRule(mine, "employer")
    inside = _inside(mine)
    listed = {nocase(n) for e in mine for n in e.all_names()}
    return len({nocase(n) for n in school_names(q) 
                if nocase(n) not in listed and (rule.entry_for(n) or inside(n))})


def widened(q: Query, e: Entry) -> Widened:
    """The entry with every printed spelling and slug in the database that the read layer's masker takes for it and
    the lists don't hold yet (MaskRule), so the search's count leaves out every row its read leaves out.

    Read through indexes alone, each statement's plan read first and a statement that would scan a table left out and
    counted: the case index's words table and slug indexes (the master search's own rows), each case table's slug
    index, and the names those tables print beside a slug the rule takes. A spelling the format can't carry (a
    separator in it) is counted, never written. Counts only: nothing here prints a name.
    """
    counts = dict.fromkeys(("names", "slugs", "uncarried", "unread", "wide", "unsettled"), 0)
    names: set[str] = set()
    slugs: set[str] = set()
    done: set = set()
    uncarried: set[str] = set()
    if e.kind == "employer":
        names.update(school_names(q))
    for _ in range(WIDEN_ROUNDS):
        _read_words(q, e, names, slugs, done, counts)
        _read_slug_ranges(q, e, slugs, done, counts)
        rule = MaskRule([e], e.kind)
        held = set(e.all_slugs())
        new_slugs = sorted(s for s in slugs if s not in held and not FORBIDDEN.search(s) and rule.entry_for(s))
        _read_names_beside(q, e, new_slugs, names, done, counts)
        listed = {nocase(n) for n in e.all_names()}
        taken = sorted({n for n in names if nocase(n) not in listed and rule.entry_for(n)}, key=lambda n: (nocase(n), n))
        new_names = list(_unique_by((n for n in taken if not FORBIDDEN.search(n)), nocase))
        uncarried.update(nocase(n) for n in taken if FORBIDDEN.search(n))
        if not new_slugs and not new_names:
            break
        counts["slugs"] += len(new_slugs)
        counts["names"] += len(new_names)
        e = replace(e, slugs=(*e.all_slugs(), *new_slugs), names=(*e.all_names(), *new_names))
    else:
        counts["unsettled"] = 1
    if e.kind == "employer":
        # A school or campus name that only holds the name inside it is hidden by the site's scrub; the search's
        # counts leave a row out by its listed spelling alone. Added after the rounds, so it widens nothing further.
        inside = _inside([e])
        listed = {nocase(n) for n in e.all_names()}
        held_in = sorted((n for n in school_names(q) if nocase(n) not in listed and inside(n)), key=lambda n: (nocase(n), n))
        more = list(_unique_by((n for n in held_in if not FORBIDDEN.search(n)), nocase))
        uncarried.update(nocase(n) for n in held_in if FORBIDDEN.search(n))
        counts["names"] += len(more)
        e = replace(e, names=(*e.all_names(), *more))
    counts["uncarried"] = len(uncarried)
    check_fields(e)
    return Widened(e, counts)

#!/usr/bin/env python3
"""Which employer page every spelling in every program belongs to.

DOL prints the name that went on each form, so one employer arrives under many
spellings across PERM, H-1B LCAs, wage requests and H-2A, H-2B and CW-1. Until
Oct 4 2026 an employer page found its non-PERM rows by a TEXT PREFIX of its
name, which both over- and under-counted (measured on the 40 busiest PERM
employers):

* over: Intel's page counted 8,219 LCAs filed by Intellectt, Inteli Platforms
  and Inteliroute (39% over), and Apple's counted Apple Tree Dental and an
  Applebee's franchise group;
* under, had the prefix been made exact: "Salesforce.com, Inc." (5,645 LCAs),
  "JPMORGAN CHASE &amp; CO." and "FMR LLC d/b/a Fidelity Investments".

This builds `employer_page_map`: for every employer slug in every program
table, the ONE page its rows belong to, by `program_key` equality
(entity_identity.py), in this order:

1. a published PERM employer (`perm_entities`): its own slug, an alias of it
   (`perm_entity_alias`), or a spelling whose key equals one of its names';
2. a live-only PERM employer (`perm_live_only_index`), the same way;
3. otherwise an employer with no PERM page, grouped by key: one page per group
   (`employer_other_index`), for every employer holding H-1B, wage-request or
   seasonal filings. A group keeps a slug already published (by an earlier
   build of this table, or as an Oct 3 seasonal-only page) when it holds one,
   so a page's URL doesn't move when its spellings' volumes shift. A spelling
   whose group merged into another keeps a map row, so its old URL can
   redirect to the page it now belongs to.

USCIS's H-1B approvals and the lottery FOIA rows map to pages too, but never
make a page on their own: a page needs a filing we hold.

DOL's FY2008 to FY2019 H-1B files are filings we hold too. Their table changes
only when one of them loads, so their spellings are counted then, into
`history_lca_spellings` (lca_history_totals.py), and read here as LCAs: an
employer with only older LCAs gets a page, and an older spelling of any
employer reaches its page.

Counts in `employer_other_index` are published rows plus live rows DOL hasn't
published yet, by program, decided by case-number prefix (a P-400 wage
request is H-2B, not a PERM wage request). Both tables are written as diffs,
with one normaliser for both sides (libSQL returns integers as strings), and
the slugs of changed index rows join `changed-employer-slugs.json` when the
nightly sweep wrote one.

It also builds `firm_page_map`, the same thing for law firms: the H-1B,
wage-request and seasonal files key a firm by its printed name
(`attorney_slug`), and a firm page reads every spelling the map assigns it.
Firms are matched by `program_key` and then by the attorney-only typo rules
(`typo_aliases`), over every program's spellings at once, so "Fragomen Del
Rey Bersen Loewy" in an LCA reaches Fragomen's page. Only firms with a PERM
page get one; a spelling that lands on no page maps to nothing.

Usage:
    python3 scripts/build_employer_map.py            # rebuild all three tables
    python3 scripts/build_employer_map.py --dry-run  # read, and report what a run would write and how long
    python3 scripts/build_employer_map.py --max-writes 100000  # write part; the next run writes the rest
"""
from __future__ import annotations

import argparse
import itertools
import json
import pathlib
import sys
import time
from collections import Counter, defaultdict

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from entity_identity import (  # noqa: E402
    entity_key, legal_name, program_key, readable, spacing_aliases, typo_aliases)
from lib_address_names import (  # noqa: E402
    StoredNames, address_rows, fix_cases, holds_address, remove_address_pages, stop_if_many)
from lca_history_rollups import FIRMS as LCA_HISTORY_FIRMS  # noqa: E402
from lib_db import SLUG_WINDOWS, Database, dicts_of, et_date, last_ok_ms, nothing_read, query_rows, record_run, rows_of, slug_window  # noqa: E402
from lib_search_changes import announce  # noqa: E402
from lib_kept_reads import kept_rows  # noqa: E402
from lib_withheld import Matcher, matcher_for  # noqa: E402

MAP = "employer_page_map"
INDEX = "employer_other_index"
MAP_COLS = ["source_slug", "page_slug", "page_kind", "key"]
INDEX_COLS = ["slug", "name", "cases", "perm", "lca", "pwd", "h2a", "h2b", "cw1", "first_filed", "rank", "last_changed"]
DDL = [
    f"""CREATE TABLE IF NOT EXISTS {MAP} (
        source_slug TEXT PRIMARY KEY,
        page_slug TEXT NOT NULL,
        page_kind TEXT NOT NULL,
        key TEXT NOT NULL)""",
    f"CREATE INDEX IF NOT EXISTS {MAP}_page ON {MAP} (page_slug)",
    # A page asks for its sources in order; this index answers without visiting the rows (3.0 to 1.8 ms).
    f"CREATE INDEX IF NOT EXISTS {MAP}_page_src ON {MAP} (page_slug, source_slug)",
    # The browser extension's lookup (src/lib/api/employerLookup.ts) finds a
    # printed name's page by its program key; it reads this column only once
    # the index exists, since without it every lookup walks the whole map.
    f"CREATE INDEX IF NOT EXISTS {MAP}_key ON {MAP} (key)",
    f"""CREATE TABLE IF NOT EXISTS {INDEX} (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        cases INTEGER NOT NULL,
        perm INTEGER NOT NULL,
        lca INTEGER NOT NULL,
        pwd INTEGER NOT NULL,
        h2a INTEGER NOT NULL,
        h2b INTEGER NOT NULL,
        cw1 INTEGER NOT NULL,
        first_filed TEXT,
        rank INTEGER NOT NULL,
        last_changed TEXT)""",
    f"CREATE INDEX IF NOT EXISTS {INDEX}_rank ON {INDEX} (rank)",
    # The master search's list of these employers reads a first letter A to Z and filters by name and counts; this
    # covering index serves those reads without visiting the 440,000 rows (a letter's count took 2.6 s without it).
    f"CREATE INDEX IF NOT EXISTS {INDEX}_by_slug ON {INDEX} (slug, name, cases, lca, pwd, h2a, h2b, cw1, perm, first_filed)",
]
FIRM_MAP = "firm_page_map"
FIRM_MAP_COLS = ["source_slug", "page_slug", "key"]
DDL += [
    f"""CREATE TABLE IF NOT EXISTS {FIRM_MAP} (
        source_slug TEXT PRIMARY KEY,
        page_slug TEXT NOT NULL,
        key TEXT NOT NULL)""",
    f"CREATE INDEX IF NOT EXISTS {FIRM_MAP}_page ON {FIRM_MAP} (page_slug)",
]
# The program tables that name the representing firm.
FIRM_SOURCES = ("lca_cases", "pwd_cases", "seasonal_cases")
CHANGED_SLUGS_PATH = "changed-employer-slugs.json"
MAX_CHANGED_SLUGS = 800  # the revalidate route's MAX_PATHS
WRITE_CHUNK = 400
WRITE_PAUSE_S = 0.3

# Which program a case-number prefix belongs to. Anything not listed (an older
# PERM form, a prefix DOL adds later) is counted under the table it came from.
PROGRAM_OF_PREFIX = {
    "P-100-": "pwd",
    "I-200-": "lca", "I-201-": "lca", "I-202-": "lca", "I-203-": "lca",
    "H-300-": "h2a", "JO-A-300-": "h2a",
    "H-400-": "h2b", "P-400-": "h2b",
    "C-500-": "cw1", "P-500-": "cw1",
}
FILING_PROGRAMS = ("perm", "lca", "pwd", "h2a", "h2b", "cw1")
PAGE_PROGRAMS = ("lca", "pwd", "h2a", "h2b", "cw1")  # what earns a page with no PERM record

# (table, name column, first-date expr, last-date expr, default program,
#  published tables a live row is checked against, so it isn't counted twice)
PREFIX_SQL = "substr(case_number, 1, length(case_number) - 12)"
CASE_SOURCES = [
    ("perm_cases", "employer_name", "received_date", "decision_date", "perm", ()),
    ("perm_cases_history", "employer_name", "received_date", "decision_date", "perm", ()),
    ("perm_live_recent", "employer_name", "filing_date", "filing_date", "perm", ()),
    ("pwd_cases", "employer_name", "received_date", "decision_date", "pwd", ()),
    ("lca_cases", "employer_name", "received_date", "decision_date", "lca", ()),
    ("seasonal_cases", "employer_name", "received_date", "decision_date", "h2a", ()),
    ("pwd_case_status", "employer_name", "filing_date", "fetched_at", "pwd", ("pwd_cases",)),
    # `lca_case_numbers`: the main file's list of published LCAs (the filings
    # themselves are in a database of their own, which this subquery can't reach).
    ("lca_case_status", "employer_name", "filing_date", "fetched_at", "lca", ("lca_case_numbers",)),
    ("seasonal_case_status", "employer_name", "filing_date", "fetched_at", "h2a", ("seasonal_cases", "pwd_cases")),
]
# The tables that change only when a published file loads: their rows are kept between runs (lib_kept_reads.py).
FILED_TABLES = ("perm_cases", "perm_cases_history", "pwd_cases", "lca_cases", "seasonal_cases")
# DOL's FY2008 to FY2019 H-1B files (`lca_cases_history`) change only when one loads, so their spellings are counted
# then, into this small table in the main database (lca_history_totals.py), and read here: never the older table
# itself, every night. An employer with only older LCAs gets its page from them.
HISTORY_SPELLINGS = "history_lca_spellings"
# Aggregate tables: they map to a page, they never make one.
NAME_SOURCES = [
    ("uscis_h1b_employers", "employer"),
    ("uscis_h2a_employers", "employer"),
    ("h1b_lottery_employers", "employer"),
]


# USCIS's Employer Data Hub abbreviates names on older petitions ("TATA
# CONSULTANCY SVCS LTD", "COGNIZANT TECH SOLNS US CORP", "UNIV OF MICHIGAN").
# Those spellings matched no page, so their approvals were on no employer's
# record: measured Oct 9 2026, 4,233 spellings and 413,406 approvals, Tata's
# 98,271 and Cognizant's 162,388 among them. A spelling that names no filing
# program and matches nothing is tried again with these words written out,
# and joins a page only when every way of writing it out reaches the same one.
# A sample of 25 joins was read by hand and all were the same employer.
ABBREVIATIONS = {
    "SVCS": ("SERVICES",), "SVC": ("SERVICE", "SERVICES"), "SERV": ("SERVICES",), "SRVCS": ("SERVICES",),
    "SOLNS": ("SOLUTIONS",), "SOLN": ("SOLUTION", "SOLUTIONS"), "TECH": ("TECHNOLOGY", "TECHNOLOGIES"),
    "TECHS": ("TECHNOLOGIES",), "TECHNOL": ("TECHNOLOGY", "TECHNOLOGIES"), "SYS": ("SYSTEMS", "SYSTEM"),
    "MGMT": ("MANAGEMENT",), "MGT": ("MANAGEMENT",), "INTL": ("INTERNATIONAL",), "NATL": ("NATIONAL",),
    "ASSOC": ("ASSOCIATES", "ASSOCIATION"), "ASSN": ("ASSOCIATION",), "UNIV": ("UNIVERSITY",),
    "HOSP": ("HOSPITAL",), "MED": ("MEDICAL",), "CTR": ("CENTER",), "CNTR": ("CENTER",), "GRP": ("GROUP",),
    "HLDGS": ("HOLDINGS",), "AMER": ("AMERICA", "AMERICAN"), "DEV": ("DEVELOPMENT",), "ENGRG": ("ENGINEERING",),
    "ENGR": ("ENGINEERING",), "CONSLT": ("CONSULTING",), "CONSULTG": ("CONSULTING",), "COMM": ("COMMUNICATIONS",),
    "MFG": ("MANUFACTURING",), "INFO": ("INFORMATION",), "SOFTWR": ("SOFTWARE",), "PHARMS": ("PHARMACEUTICALS",),
    "LABS": ("LABORATORIES",), "SCI": ("SCIENCES", "SCIENCE"), "INST": ("INSTITUTE",), "DEPT": ("DEPARTMENT",),
    "CO": ("COMPANY",),
}
MAX_WRITINGS = 16


def written_out(name: str) -> list[str]:
    """Every way of writing out the name's abbreviations, or [] when it has none."""
    words = name.upper().replace(",", " ").replace(".", " ").split()
    choices = [ABBREVIATIONS.get(w, (w,)) for w in words]
    if not any(w in ABBREVIATIONS for w in words):
        return []
    return [" ".join(c) for c in itertools.islice(itertools.product(*choices), MAX_WRITINGS)]


def log(msg: str) -> None:
    print(msg, flush=True)


def day(v) -> str | None:
    s = "" if v is None else str(v)
    return s[:10] if len(s) >= 10 and s[4] == "-" else None


def missing_table(e: Exception) -> bool:
    return "no such table" in str(e)


def new_slug() -> dict:
    return {"names": Counter(), "programs": Counter(), "first": None, "last": None}


def fold(slugs: dict, slug, name, n, program, first, last) -> None:
    if not slug:
        return
    rec = slugs.setdefault(str(slug), new_slug())
    n = int(n or 0)
    if name:
        rec["names"][str(name)] += n or 1
    if program:
        rec["programs"][program] += n
    if first and (rec["first"] is None or first < rec["first"]):
        rec["first"] = first
    if last and (rec["last"] is None or last > rec["last"]):
        rec["last"] = last


def in_windows(db: Database, ask: str, slug_col: str) -> list:
    """One grouped read, a slice of the slugs at a time: a big table in one read outlived the tunnel's 100-second cut
    (HTTP 524, Oct 26 2026). `ask` holds {where} for the slice."""
    rows: list = []
    for lo, hi in SLUG_WINDOWS:
        where, args = slug_window(slug_col, lo, hi)
        rows += rows_of(db.execute(ask.replace("{where}", where), args))
    return rows


def read_sources(db: Database, stored: StoredNames | None = None) -> dict[str, dict]:
    """Every employer slug in every program table, with names and counts. A name that's an email address is read as
    the empty field it stands for (lib_address_names.py), and `stored` keeps which rows to put right."""
    stored = stored or StoredNames(db)
    slugs: dict[str, dict] = {}
    for table, name_col, first_col, last_col, default, published in CASE_SOURCES:
        live = bool(published)
        not_published = "".join(
            f" AND NOT EXISTS (SELECT 1 FROM {p} WHERE {p}.case_number = s.case_number)" for p in published)
        ask = (f"SELECT s.employer_slug, s.{name_col}, {PREFIX_SQL.replace('case_number', 's.case_number')}, "
               f"COUNT(*), MIN(s.{first_col}), MAX(s.{last_col}) FROM {table} s "
               "WHERE {where}" + not_published + f" GROUP BY s.employer_slug, s.{name_col}, 3")
        try:
            rows = (kept_rows(db, f"employer-map-{table}", ask, lambda: in_windows(db, ask, "s.employer_slug"))
                    if table in FILED_TABLES else in_windows(db, ask, "s.employer_slug"))
        except Exception as e:  # noqa: BLE001 (the client raises RuntimeError, SQLite OperationalError)
            # A missing published table is never a reason to skip the live
            # one: every live row would drop out of the map with the run green.
            if missing_table(e) and not any(p in str(e) for p in published):
                log(f"  {table}: not present, skipped")
                continue
            raise
        for slug, name, prefix, n, first, last in rows:
            slug, name = stored.row(table, name_col, "employer_slug", slug, name)
            program = "perm" if default == "perm" else PROGRAM_OF_PREFIX.get(str(prefix or ""), default)
            fold(slugs, slug, name, n, program, day(first),
                 (et_date(last) or day(last)) if live else day(last))
        log(f"  {table}: {len(rows):,} slug and name pairs")
    read_history_spellings(db, slugs, stored)
    for table, name_col in NAME_SOURCES:
        ask = f"SELECT employer_slug, {name_col}, COUNT(*) FROM {table} " + "WHERE {where}" + f" GROUP BY employer_slug, {name_col}"
        try:
            rows = kept_rows(db, f"employer-map-{table}", ask, lambda: in_windows(db, ask, "employer_slug"))
        except Exception as e:  # noqa: BLE001 (the client raises RuntimeError, SQLite OperationalError)
            if missing_table(e):
                continue
            raise
        for slug, name, _n in rows:
            slug, name = stored.row(table, name_col, "employer_slug", slug, name)
            fold(slugs, slug, name, 0, None, None, None)
        log(f"  {table}: {len(rows):,} slug and name pairs")
    return slugs


def read_history_spellings(db: Database, slugs: dict[str, dict], stored: StoredNames) -> None:
    """Fold the older H-1B files' spellings in, as LCAs: their counts, first received day and last decided day.

    Built at the older files' load, without the cases `lca_cases` also holds, so nothing here is counted twice.
    Until its first build the table isn't there, and the map is what it was without it."""
    try:
        rows = []
        for lo, hi in SLUG_WINDOWS:
            where, args = slug_window("employer_slug", lo, hi)
            rows += rows_of(db.execute(
                "SELECT employer_slug, employer_name, n, first_received, last_decided "
                f"FROM {HISTORY_SPELLINGS} WHERE {where}", args))
    except Exception as e:  # noqa: BLE001 (the client raises RuntimeError, SQLite OperationalError)
        if missing_table(e):
            log(f"  {HISTORY_SPELLINGS}: not built yet, skipped "
                "(python3 scripts/ingest_flag_disclosure.py --program lca --history-totals)")
            return
        raise
    for slug, name, n, first, last in rows:
        slug, name = stored.row("lca_cases_history", "employer_name", "employer_slug", slug, name)
        fold(slugs, slug, name, n, "lca", day(first), day(last))
    log(f"  {HISTORY_SPELLINGS}: {len(rows):,} slug and name pairs (the FY2008 to FY2019 files)")


def read_pages(db: Database) -> dict:
    """The pages that exist already: published, aliased and live-only PERM employers."""
    perm = {str(s): (str(n or ""), str(k or ""), int(t or 0)) for s, n, k, t in rows_of(db.execute(
        "SELECT slug, name, merge_key, total FROM perm_entities WHERE kind = 'employer'")) if not holds_address(n)}
    alias = {str(s): str(t) for s, t in rows_of(db.execute(
        "SELECT slug, target_slug FROM perm_entity_alias WHERE kind = 'employer'"))}
    try:
        live = {str(s): (str(n or ""), int(c or 0)) for s, n, c in rows_of(db.execute(
            "SELECT slug, name, cases FROM perm_live_only_index")) if not holds_address(n)}
    except Exception as e:  # noqa: BLE001
        if not missing_table(e):
            raise
        live = {}
    # Slugs already published as pages with no PERM record: this table's own
    # last build, and the Oct 3 seasonal-only family it replaced. The ranks
    # this table already gave are kept (see `plan`).
    published: dict[str, int] = {}
    ranks: dict[str, int] = {}
    for table in (INDEX, "seasonal_employer_index"):
        try:
            cols = "slug, cases, rank" if table == INDEX else "slug, cases, NULL"
            for s, c, rank in rows_of(db.execute(f"SELECT {cols} FROM {table}")):
                published[str(s)] = max(published.get(str(s), 0), int(c or 0))
                if rank is not None:
                    ranks[str(s)] = int(rank)
        except Exception as e:  # noqa: BLE001
            if not missing_table(e):
                raise
    return {"perm": perm, "alias": alias, "live": live, "published": published, "ranks": ranks}


# Rows whose addresses no slug read above can see: (table, name column, slug column or None). The PERM files' firms
# have a page or an empty slug, and DOL's live PERM record holds no slug at all.
ADDRESS_READS = (
    ("perm_cases", "attorney_name", "attorney_slug"),
    ("perm_cases_history", "attorney_name", "attorney_slug"),
    ("perm_case_status", "employer_name", None),
)
CASE_WINDOW = 50_000
FACET_TABLES = ("perm_entity_facets", "perm_history_entity_facets")


def by_case_windows(db: Database, table: str, name_col: str) -> list:
    """(case_number, name) of every row holding an at sign, CASE_WINDOW rows of the case-number index at a time: read
    whole, DOL's live record took 1.45 s on the live database (Dec 26 2026), and a read past a second stalls pages."""
    out: list = []
    lo = ""
    while True:
        edge = rows_of(db.execute(f"SELECT case_number FROM {table} WHERE case_number > ? ORDER BY case_number LIMIT 1 OFFSET ?",
                                  [lo, CASE_WINDOW - 1]))
        hi = str(edge[0][0]) if edge else None
        out += rows_of(db.execute(
            f"SELECT case_number, {name_col} FROM {table} WHERE case_number > ?" + (" AND case_number <= ?" if hi else "")
            + f" AND instr({name_col}, '@') > 0", [lo, hi] if hi else [lo]))
        if hi is None:
            return out
        lo = hi


def address_case_rows(db: Database) -> dict[tuple, list[tuple]]:
    """The rows of ADDRESS_READS whose name is an address: (table, name column, slug column) -> (case number, name)."""
    found: dict[tuple, list[tuple]] = {}
    for table, name_col, slug_col in ADDRESS_READS:
        ask = f"SELECT case_number, {name_col} FROM {table} WHERE instr({name_col}, '@') > 0" + (" AND {where}" if slug_col else "")
        read = (lambda: in_windows(db, ask, "employer_slug")) if slug_col else (lambda: by_case_windows(db, table, name_col))  # noqa: B023
        try:
            # The first row is there so an answer of none is kept too, and the table isn't read again all day.
            rows = kept_rows(db, f"addresses-{table}", ask, lambda: [["", None], *read()])  # noqa: B023
        except Exception as e:  # noqa: BLE001
            if missing_table(e) or "no such column" in str(e):
                continue
            raise
        found[(table, name_col, slug_col)] = address_rows(rows)
    return found


def names_to_change(stored: StoredNames, found: dict[tuple, list[tuple]]) -> int:
    """How many distinct stored names a run would change, the figure MAX_CHANGES holds."""
    return len(stored.changes) + sum(len({name for _, name in rows}) for rows in found.values())


def put_names_right(db: Database, stored: StoredNames) -> None:
    """Write what the reads found: a row holding an email address for a name takes the firm it belongs to or no name.
    Every change is counted before the first is written, and no row is ever deleted. Counts only in the log."""
    found = address_case_rows(db)
    stop_if_many(names_to_change(stored, found))
    done = stored.write()
    for (table, name_col, slug_col), rows in found.items():
        done[table] += fix_cases(db, table, name_col, slug_col, rows, stored)
        announce(db, "case", [case for case, _ in rows])
    if any(done.values()):
        log("  email addresses in a name's field, rows put right: " + ", ".join(f"{t} {n:,}" for t, n in sorted(done.items()) if n))


def listed_addresses(db: Database) -> dict[str, list]:
    """An address's lines in other pages' lists (an employer's law firms, a firm's clients), by table."""
    out: dict[str, list] = {}
    for table in FACET_TABLES:
        ask = (f"SELECT kind, slug, facet, pos, label FROM {table} WHERE kind = '%s' AND {{where}} "
               "AND facet IN ('attorney', 'employer') AND instr(label, '@') > 0")
        try:
            out[table] = [r for kind in ("employer", "attorney", "occupation") for r in in_windows(db, ask % kind, "slug")]
        except Exception as e:  # noqa: BLE001
            if not missing_table(e):
                raise
    return out


def address_pages_command(db: Database, yes: bool) -> int:
    """`--remove-address-pages`: the counts by table, and the rows gone only with `--yes`."""
    counts = remove_address_pages(db, listed_addresses(db), yes)
    log(("removed: " if yes else "would remove: ") + (", ".join(f"{t} {n:,}" for t, n in sorted(counts.items()) if n) or "no rows"))
    if not yes:
        log("nothing deleted; add --yes to delete these rows")
    return 0


def modal_name(names: Counter) -> str | None:
    if not names:
        return None
    return max(names, key=lambda n: (names[n], n))


def plan(slugs: dict[str, dict], pages: dict,
         withheld: Matcher | None = None) -> tuple[list[list], list[list], dict]:
    """(map rows, index rows, stats). Pure, for the test.

    `withheld` (the employers'): a spelling joins only spellings and pages of the same withheld entity or of none, so
    a withheld name never moves onto another employer's page, and its trade-name spelling never names a page. Without
    the lists no trade name or "(US)" is joined to anything: unknown isn't empty."""
    perm, alias, live, published_pages = pages["perm"], pages["alias"], pages["live"], pages["published"]

    # Rule D (entity_identity.py): keys with the same letters and the gaps elsewhere
    # ("wal mart associates" / "walmart associates") match as one, the busiest
    # spelling as the root. Only MATCHING goes through it; each row still stores its
    # own spelling's key, which the lookup's exact step reads.
    known = withheld is not None and withheld.known

    def own(name: str | None) -> str:
        """The program key, or the whole name's where the lists aren't there to check a trade-name join."""
        text = readable(name or "")
        return program_key(text) if known or legal_name(text) == text else entity_key(text)

    weight: Counter = Counter()
    for _slug, (name, merge_key, total) in perm.items():
        weight[own(name)] += total
        weight[own(merge_key)] += total
    for _slug, (name, cases) in live.items():
        weight[own(name)] += cases
    for rec in slugs.values():
        for name_, n in rec["names"].items():
            weight[own(name_)] += n
    weight.pop("", None)
    spacing = spacing_aliases(dict(weight))

    def match_key(name: str | None) -> str:
        k = own(name or "")
        return spacing.get(k, k)

    # Every key a published page answers to: its name, its merge key, and every
    # spelling the PERM tables hold under its slug. The busier page wins a key
    # two pages share.
    perm_keys: dict[str, tuple[int, str]] = {}

    def claim(keys: dict, key: str, weight: int, slug: str) -> None:
        if key and (key not in keys or (weight, slug) > keys[key]):
            keys[key] = (weight, slug)

    for slug, (name, merge_key, total) in perm.items():
        for key in {match_key(name), match_key(merge_key)}:
            claim(perm_keys, key, total, slug)
        for name_ in slugs.get(slug, new_slug())["names"]:
            claim(perm_keys, match_key(name_), total, slug)
    live_keys: dict[str, tuple[int, str]] = {}
    for slug, (name, cases) in live.items():
        claim(live_keys, match_key(name), cases, slug)
        for name_ in slugs.get(slug, new_slug())["names"]:
            claim(live_keys, match_key(name_), cases, slug)

    def held(slug: str) -> str | None:
        """The withheld entity a spelling is, by its slug or any name it printed."""
        return withheld_page(slug, slugs.get(slug, new_slug())["names"], withheld) if withheld else None

    def target(slug: str, name: str) -> str | None:
        """The withheld entity a page is, by its slug or name."""
        return withheld.page_for(name=name, slug=slug) if withheld else None

    def shows_trade(slug: str) -> bool:
        """A withheld entity's spelling that prints a trade name, which mustn't name its page."""
        name = modal_name(slugs[slug]["names"]) or ""
        return bool(held(slug)) and legal_name(name) != name

    def written_out_page(rec: dict) -> tuple[str, str] | None:
        """The one page every written-out form of the spelling reaches, or None."""
        perm_hits, live_hits = set(), set()
        for form in written_out(modal_name(rec["names"]) or ""):
            k = match_key(form)
            if k in perm_keys:
                perm_hits.add(perm_keys[k][1])
            elif k in live_keys:
                live_hits.add(live_keys[k][1])
        if len(perm_hits) == 1:
            return (next(iter(perm_hits)), "perm")
        if not perm_hits and len(live_hits) == 1:
            return (next(iter(live_hits)), "live")
        return None

    rows: list[list] = []
    groups: dict[tuple, list[str]] = defaultdict(list)
    stats = Counter()
    own_key: dict[str, str] = {}
    for slug, rec in slugs.items():
        key = own(modal_name(rec["names"]) or slug.replace("-", " "))
        own_key[slug] = key
        mk = spacing.get(key, key)
        if slug in perm:
            rows.append([slug, slug, "perm", key]); stats["perm_own"] += 1
        elif slug in alias and alias[slug] in perm and held(slug) == target(alias[slug], perm[alias[slug]][0]):
            rows.append([slug, alias[slug], "perm", key]); stats["perm_alias"] += 1
        elif slug in live:
            rows.append([slug, slug, "live", key]); stats["live_own"] += 1
        elif mk and mk in perm_keys and held(slug) == target(perm_keys[mk][1], perm[perm_keys[mk][1]][0]):
            rows.append([slug, perm_keys[mk][1], "perm", key]); stats["perm_key"] += 1
        elif mk and mk in live_keys and held(slug) == target(live_keys[mk][1], live[live_keys[mk][1]][0]):
            rows.append([slug, live_keys[mk][1], "live", key]); stats["live_key"] += 1
        elif (not any(rec["programs"].values()) and not held(slug)
              and (hit := written_out_page(rec))):
            # USCIS's and the lottery's spellings only: one that files nothing
            # never had a page of its own, so joining it moves no URL.
            rows.append([slug, hit[0], hit[1], key]); stats["abbreviation_key"] += 1
        else:
            groups[(mk or f"slug:{slug}", held(slug) or "")].append(slug)

    index: list[dict] = []
    for (key, _held), members in groups.items():
        programs = Counter()
        names = Counter()
        first = last = None
        for s in members:
            rec = slugs[s]
            programs.update(rec["programs"])
            if not shows_trade(s) or all(map(shows_trade, members)):
                names.update(rec["names"])
            if rec["first"] and (first is None or rec["first"] < first):
                first = rec["first"]
            if rec["last"] and (last is None or rec["last"] > last):
                last = rec["last"]
        if not any(programs[p] for p in PAGE_PROGRAMS):
            stats["no_filings"] += len(members)
            continue  # USCIS or lottery rows alone, or PERM rows with no page: no page to point at
        eligible = [s for s in members if not shows_trade(s)] or members
        published = [s for s in eligible if s in published_pages]
        if published:
            page = max(published, key=lambda s: (published_pages[s], -len(s), s))
        else:
            page = max(eligible, key=lambda s: (sum(slugs[s]["programs"].values()), -len(s), s))
        for s in members:
            rows.append([s, page, "other", own_key.get(s, "") if not key.startswith("slug:") else ""])
        stats["other_slugs"] += len(members)
        index.append({"slug": page, "name": modal_name(names) or page, "programs": programs,
                      "first": first, "last": last})

    # RANKS STAY PUT. The sitemap reads this table in rank windows, so a rank
    # is an address. Ranked densely by first filing, one new employer with an
    # old first filing shifted everyone after it: the second build on Oct 4
    # 2026 rewrote 177,542 of 182,196 rows for 24 newcomers. An employer keeps
    # the rank it was given; newcomers go after the last one, oldest first
    # filing first. A removed employer leaves a gap, which a window tolerates.
    prior = pages.get("ranks", {})
    kept = [r for r in index if r["slug"] in prior]
    fresh = sorted((r for r in index if r["slug"] not in prior), key=lambda r: (r["first"] or "9999", r["slug"]))
    next_rank = max((prior[r["slug"]] for r in kept), default=0) + 1
    for r in kept:
        r["rank"] = prior[r["slug"]]
    for offset, r in enumerate(fresh):
        r["rank"] = next_rank + offset
    index = sorted(kept + fresh, key=lambda r: r["rank"])
    index_rows = []
    for r in index:
        p = r["programs"]
        rank = r["rank"]
        cases = sum(p[k] for k in PAGE_PROGRAMS)
        index_rows.append([r["slug"], r["name"], cases, p["perm"], p["lca"], p["pwd"], p["h2a"], p["h2b"], p["cw1"],
                           r["first"], rank, r["last"]])
    stats["other_pages"] = len(index_rows)
    rows.sort(key=lambda r: r[0])
    return rows, index_rows, dict(stats)


def read_firm_sources(db: Database, stored: StoredNames | None = None) -> dict[str, Counter]:
    """Every firm spelling in the program files: slug -> {printed name: filings}, addresses read as `read_sources`
    reads them."""
    stored = stored or StoredNames(db)
    spellings: dict[str, Counter] = defaultdict(Counter)
    for table in FIRM_SOURCES:
        ask = f"SELECT attorney_slug, attorney_name, COUNT(*) FROM {table} " + "WHERE {where} GROUP BY attorney_slug, attorney_name"
        try:
            rows = kept_rows(db, f"firm-map-{table}", ask, lambda: in_windows(db, ask, "attorney_slug"))
        except Exception as e:  # noqa: BLE001
            if missing_table(e) or "no such column" in str(e):
                log(f"  {table}: no firm column, skipped")
                continue
            raise
        for slug, name, n in rows:
            slug, name = stored.row(table, "attorney_name", "attorney_slug", slug, name)
            if slug and name:
                spellings[str(slug)][str(name)] += int(n or 0)
        log(f"  {table}: {len(rows):,} firm slug and name pairs")
    # FY2019's H-1B file names the firm too. Its spellings come from the counts its load made
    # (lca_history_rollups.py, a small table in this database): the older table itself is never read nightly.
    try:
        rows = rows_of(db.execute(
            f"SELECT attorney_slug, attorney_name, SUM(filings) FROM {LCA_HISTORY_FIRMS} "
            "WHERE attorney_slug <> '' GROUP BY attorney_slug, attorney_name"))
    except Exception as e:  # noqa: BLE001
        if not missing_table(e):
            raise
        rows = []
    for slug, name, n in rows:
        slug, name = stored.row("lca_cases_history", "attorney_name", "attorney_slug", slug, name)
        if slug and name:
            spellings[str(slug)][str(name)] += int(n or 0)
    log(f"  {LCA_HISTORY_FIRMS}: {len(rows):,} firm slug and name pairs")
    return spellings


def read_firm_pages(db: Database) -> dict[str, tuple[str, str, int]]:
    """Every law-firm page: slug -> (name, merge key, total)."""
    return {str(s): (str(n or ""), str(k or ""), int(t or 0)) for s, n, k, t in rows_of(db.execute(
        "SELECT slug, name, merge_key, total FROM perm_entities WHERE kind = 'attorney'")) if not holds_address(n)}


def plan_firms(spellings: dict[str, Counter], pages: dict[str, tuple[str, str, int]],
               withheld: Matcher | None = None) -> tuple[list[list], dict]:
    """(map rows, stats): each program spelling of a firm that has a page. Pure, for the test.

    A spelling lib_withheld.Matcher knows as a withheld firm's (its slug, any name it printed, an alias, the entity
    key of either) maps to that firm's page before any key rule, so the page's masking covers it on every page that
    reads the map (convex/lib/withheldNames.ts). `stats["withheld"]` counts them, naming none."""
    page_of_key: dict[str, tuple[int, str]] = {}
    totals: Counter = Counter()
    for slug, (name, merge_key, total) in pages.items():
        for key in {program_key(name), program_key(merge_key)}:
            if key and (key not in page_of_key or (total, slug) > page_of_key[key]):
                page_of_key[key] = (total, slug)
            if key:
                totals[key] += total
    key_of: dict[str, str] = {}
    for slug, names in spellings.items():
        key = program_key(modal_name(names) or "")
        if key:
            key_of[slug] = key
            totals[key] += sum(names.values())
    # The attorney-only typo rules, over every spelling in every file at once.
    root = typo_aliases(dict(totals), "attorney")
    rows: list[list] = []
    stats = Counter()
    for slug, key in sorted(key_of.items()):
        held = withheld_page(slug, spellings[slug], withheld) if withheld else None
        if held and held in pages:
            rows.append([slug, held, key])
            stats["withheld"] += 1
            continue
        # A key that IS a page's key stays on that page: the typo rules only
        # place spellings that have no page of their own.
        own = page_of_key.get(key)
        page = own or page_of_key.get(root.get(key, key))
        if page is None:
            stats["no_page"] += 1
            continue
        rows.append([slug, page[1], key])
        stats["key" if own else "typo"] += 1
    return rows, dict(stats)


def withheld_page(slug: str, names: Counter, withheld: Matcher) -> str | None:
    """The withheld firm's page a spelling belongs to, by its slug or any name it printed, or None."""
    return withheld.page_for(slug=slug) or next(
        (p for p in (withheld.page_for(name=n) for n in sorted(names)) if p), None)


def norm(row: list, cols: list[str]) -> tuple:
    ints = {"cases", "perm", "lca", "pwd", "h2a", "h2b", "cw1", "rank"}
    return tuple(int(v or 0) if c in ints else (None if v is None else str(v)) for c, v in zip(cols, row))


DELETE_CHUNK = 500
# About how long one write request takes on the server, for the dry run's estimate (a guess until a run measures it).
WRITE_REQUEST_S = 0.25


def diff(db: Database, table: str, cols: list[str], want: list[list]) -> tuple[list[list], list[str]]:
    """(rows to write, keys to remove): what differs between `want` and what the table holds. A table not made yet
    holds nothing."""
    stored = {}
    try:
        got = rows_of(db.execute(f"SELECT {','.join(cols)} FROM {table}"))
    except Exception as e:  # noqa: BLE001 (the client raises RuntimeError, SQLite OperationalError)
        if not missing_table(e):
            raise
        got = []
    for r in got:
        n = norm(list(r), cols)
        stored[n[0]] = n
    changed = [w for w in want if stored.get(w[0]) != norm(w, cols)]
    wanted = {w[0] for w in want}
    gone = [k for k in stored if k not in wanted]
    return changed, gone


def diff_counts(db: Database, table: str, cols: list[str], want: list[list]) -> tuple[int, int]:
    """How many rows a run would write and remove, writing nothing: the dry run's count."""
    changed, gone = diff(db, table, cols, want)
    return len(changed), len(gone)


def write_plan(counts: dict[str, tuple[int, int]], pause: float) -> dict:
    """The dry run's estimate for {table: (rows to write, rows to remove)}: rows, write requests and minutes."""
    requests = sum(-(-gone // DELETE_CHUNK) + -(-changed // WRITE_CHUNK) for changed, gone in counts.values())
    rows = sum(changed + gone for changed, gone in counts.values())
    return {"rows": rows, "requests": requests, "minutes": round(requests * (pause + WRITE_REQUEST_S) / 60, 1)}


def announce_moved(db: Database, table: str, kind: str, sources: list[str]) -> None:
    """Tell the case index which pages' cases are about to move: where each changed spelling is filed now, its page or,
    unmapped, its own name. Read before the write."""
    now: dict[str, str] = {}
    if query_rows(db, f"PRAGMA table_info({table})"):
        for i in range(0, len(sources), DELETE_CHUNK):
            chunk = sources[i:i + DELETE_CHUNK]
            now.update((str(s), str(p)) for s, p in rows_of(db.execute(
                f"SELECT source_slug, page_slug FROM {table} WHERE source_slug IN ({','.join('?' * len(chunk))})", chunk)))
    announce(db, kind, [now.get(s, s) for s in sources])


def write_diff(db: Database, table: str, cols: list[str], want: list[list],
               limit: int | None = None, moves: str | None = None) -> tuple[int, int, list[str]]:
    """`moves`: the kind of page this table maps spellings to, told to the case index (announce_moved)."""
    """Bring the table to `want`: removals first, then changed rows, each request small. `limit` caps the rows this
    run writes and removes; the next run writes what's left, since it writes only what still differs."""
    changed, gone = diff(db, table, cols, want)
    if limit is not None:
        gone = gone[:max(0, limit)]
        changed = changed[:max(0, limit - len(gone))]
    if moves:
        announce_moved(db, table, moves, [w[0] for w in changed] + gone)
    for i in range(0, len(gone), DELETE_CHUNK):
        chunk = gone[i:i + DELETE_CHUNK]
        db.execute(f"DELETE FROM {table} WHERE {cols[0]} IN ({','.join('?' for _ in chunk)})", chunk)
        time.sleep(WRITE_PAUSE_S)
    marks = "(" + ",".join("?" * len(cols)) + ")"
    for i in range(0, len(changed), WRITE_CHUNK):
        chunk = changed[i:i + WRITE_CHUNK]
        db.execute(f"INSERT OR REPLACE INTO {table} ({','.join(cols)}) VALUES " + ",".join([marks] * len(chunk)),
                   [v for row in chunk for v in row])
        time.sleep(WRITE_PAUSE_S)
    return len(changed), len(gone), [w[0] for w in changed] + gone


def add_changed_slugs(slugs: list[str], path: str = CHANGED_SLUGS_PATH) -> int:
    """Append these pages to the nightly expiry list, if the sweep wrote one."""
    p = pathlib.Path(path)
    if not p.exists() or not slugs:
        return 0
    try:
        doc = json.loads(p.read_text() or "{}")
    except ValueError:
        doc = {}
    have = list(doc.get("slugs") or [])
    room = max(0, MAX_CHANGED_SLUGS - len(have))
    seen = set(have)
    add = [s for s in slugs if s not in seen][:room]
    doc["slugs"] = have + add
    p.write_text(json.dumps(doc))
    return len(add)


def main() -> int:
    global WRITE_PAUSE_S
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--show", nargs="*", default=[], metavar="PAGE_SLUG",
                    help="with --dry-run: every spelling that lands on these pages, with its counts")
    ap.add_argument("--biggest", type=int, default=0, metavar="N",
                    help="with --dry-run: the N pages that gather the most spellings")
    ap.add_argument("--pause", type=float, default=WRITE_PAUSE_S, metavar="SECONDS",
                    help="pause between write requests; the first full build writes about 515,000 rows")
    ap.add_argument("--max-writes", type=int, metavar="ROWS",
                    help="write and remove at most this many rows across the three tables, then stop; the next run "
                         "writes what's left. For a first build bigger than the sweep's time (the dry run says).")
    ap.add_argument("--unless-newer-than", type=float, metavar="HOURS",
                    help="do nothing when the last good build ended less than this many hours ago")
    ap.add_argument("--remove-address-pages", action="store_true",
                    help="only count, by table, the stored pages and list lines whose name is an email address; with "
                         "--yes, delete them. Run by a person, never by a sweep, a timer or a release")
    ap.add_argument("--yes", action="store_true", help="with --remove-address-pages: delete the rows it counts")
    args = ap.parse_args()
    if args.yes and not args.remove_address_pages:
        ap.error("--yes goes with --remove-address-pages")
    if args.remove_address_pages:
        return address_pages_command(Database(), args.yes)
    WRITE_PAUSE_S = max(0.0, args.pause)
    started = time.time()
    db = Database()
    if args.unless_newer_than is not None and (last := last_ok_ms(db, "build_employer_map.py")) is not None:
        hours = (started - last / 1000) / 3600
        if hours < args.unless_newer_than:
            log(f"the employer map was built {hours:.1f} hours ago; it stands")
            return 0
    stored = StoredNames(db)
    slugs = read_sources(db, stored)
    pages = read_pages(db)
    employers = matcher_for(lambda sql, a: dicts_of(db.execute(sql, a)), "employer", log=log)
    if not employers.known:
        log("FATAL: refused before any write: trade-name joins can't be checked without the withheld list")
        return 1
    rows, index_rows, stats = plan(slugs, pages, employers)
    log(f"employer slugs {len(slugs):,}; map rows {len(rows):,}; {stats}")
    withheld = matcher_for(lambda sql, a: dicts_of(db.execute(sql, a)), "firm", log=log)
    firm_rows, firm_stats = plan_firms(read_firm_sources(db, stored), read_firm_pages(db), withheld)
    log(f"firm spellings mapped {len(firm_rows):,}; {firm_stats}")
    if args.dry_run:
        log(f"  stored names a run would put right (an email address): {names_to_change(stored, address_case_rows(db)):,}")
        for row in index_rows[:5]:
            log(f"  {row}")
        by_page: dict[str, list[list]] = defaultdict(list)
        for r in rows:
            by_page[r[1]].append(r)
        for page in args.show:
            log(f"page {page}: {len(by_page.get(page, []))} spellings")
            for src, _page, kind, key in by_page.get(page, []):
                rec = slugs.get(src, new_slug())
                log(f"  {kind} {src!r} key={key!r} {dict(rec['programs'])} {modal_name(rec['names'])!r}")
        for page, members in sorted(by_page.items(), key=lambda kv: -len(kv[1]))[:args.biggest]:
            log(f"  {len(members):>4} spellings -> {members[0][2]} {page!r}: "
                + ", ".join(m[0] for m in members[:6]))
        # What a real run would write, so a first build after a big change (DOL's older H-1B files joining the map)
        # can be checked against the sweep's time before it runs, and run in parts with --max-writes if it won't fit.
        counts = {MAP: diff_counts(db, MAP, MAP_COLS, rows), FIRM_MAP: diff_counts(db, FIRM_MAP, FIRM_MAP_COLS, firm_rows),
                  INDEX: diff_counts(db, INDEX, INDEX_COLS, index_rows)}
        plan_ = write_plan(counts, WRITE_PAUSE_S)
        log("  would write: " + "; ".join(f"{t} {c:,} rows, remove {g:,}" for t, (c, g) in counts.items())
            + f"; {plan_['rows']:,} rows in {plan_['requests']:,} requests, about {plan_['minutes']} minutes of writing "
            f"at --pause {WRITE_PAUSE_S} (plus the reads above, {time.time() - started:.0f}s)")
        return 0
    if nothing_read(db, "build_employer_map.py", min(len(rows), len(index_rows)),
                    f"{len(rows):,} spellings and {len(index_rows):,} employers", started_at=started):
        return 1
    put_names_right(db, stored)
    for ddl in DDL:
        db.execute(ddl)
    budget = args.max_writes
    m_changed, m_gone, _ = write_diff(db, MAP, MAP_COLS, rows, budget, moves="employer")
    if budget is not None:
        budget = max(0, budget - m_changed - m_gone)
    f_changed, f_gone, _ = write_diff(db, FIRM_MAP, FIRM_MAP_COLS, firm_rows, budget, moves="firm")
    if budget is not None:
        budget = max(0, budget - f_changed - f_gone)
    i_changed, i_gone, page_slugs = write_diff(db, INDEX, INDEX_COLS, index_rows, budget)
    left = None
    if args.max_writes is not None:
        left = sum(sum(diff_counts(db, t, c, w)) for t, c, w in
                   ((MAP, MAP_COLS, rows), (FIRM_MAP, FIRM_MAP_COLS, firm_rows), (INDEX, INDEX_COLS, index_rows)))
    got_map = int(rows_of(db.execute(f"SELECT count(*) FROM {MAP}"))[0][0] or 0)
    got_index = int(rows_of(db.execute(f"SELECT count(*) FROM {INDEX}"))[0][0] or 0)
    top = int(rows_of(db.execute(f"SELECT max(rank) FROM {INDEX}"))[0][0] or 0)
    got_firms = int(rows_of(db.execute(f"SELECT count(*) FROM {FIRM_MAP}"))[0][0] or 0)
    want_top = max((r[INDEX_COLS.index("rank")] for r in index_rows), default=0)
    ok = (got_map == len(rows) and got_index == len(index_rows) and top == want_top
          and got_firms == len(firm_rows))
    if left:
        # Stopped on its own cap: the tables are part way, by design, and the next run writes the rest.
        add_changed_slugs(page_slugs)
        log(f"  stopped at --max-writes {args.max_writes:,}: {left:,} rows left for the next run")
        record_run(db, "build_employer_map.py", status="ok", rows_written=m_changed + i_changed + f_changed,
                   note=f"partial, --max-writes {args.max_writes:,}: {left:,} rows left for the next run",
                   started_at=started)
        return 0
    expired = add_changed_slugs(page_slugs)
    log(f"  {'ok ' if ok else 'MISMATCH'} {MAP} {got_map:,} of {len(rows):,} ({m_changed:,} written, {m_gone:,} removed); "
        f"{INDEX} {got_index:,} of {len(index_rows):,} ({i_changed:,} written, {i_gone:,} removed, max rank {top:,}); "
        f"{FIRM_MAP} {got_firms:,} of {len(firm_rows):,} ({f_changed:,} written, {f_gone:,} removed); "
        f"{expired:,} pages queued to expire")
    record_run(db, "build_employer_map.py", status="ok" if ok else "failed", rows_written=m_changed + i_changed + f_changed,
               note=f"{len(index_rows):,} employers with no PERM page; {len(rows):,} spellings mapped",
               started_at=started)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

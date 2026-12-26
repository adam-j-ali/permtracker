"""An email address is never a firm's or an employer's name.

Some forms carry an address where the firm's or the employer's name belongs, and DOL's files print it as filed. It
says who a person is and names no firm, so nothing here keeps one:

* text beside the address is the name ("Example Law LLC, info@example.com" is "Example Law LLC");
* a firm's address at a domain DOL prints beside one firm we have a page for (`firm_email_domains`) is that firm;
* anything else is an empty field: the case stays, whole, with nobody named.

`printed_firm` and `printed_employer` are the rule, asked wherever a file's or a live answer's name is read. Rows
stored before the rule are put right by `StoredNames`, which build_employer_map.py runs with every pass; it changes
names and never deletes a row (`remove_address_pages` does, and only a person runs it). No address is ever printed or put in an error: counts only.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Callable, Iterable

from lib_db import Database, db_setting, dicts_of, missing_table, rows_of
from lib_slugs import slugify

ADDRESS = re.compile(r"[^\s@<>()\[\],;:/|]+@[a-z0-9.-]+\.[a-z]{2,24}\b", re.I)
# Words left beside an address that name nobody.
FILLER = frozenset({"email", "e", "mail", "mailto", "contact", "and", "or", "at", "of", "the", "co", "attn", "attorney",
                    "attorneys", "law", "firm", "office", "offices", "esq", "na", "none", "llc", "llp", "pc", "inc"})
# More pages than this named by an address means the rule went wrong, never the file.
MAX_PAGES = 200
# The same for the stored names one run may change, counted as distinct (table, slug, name): past it nothing is
# written, since a rule gone wrong would blank names across the case tables. The whole history held 193 on Dec 26 2026.
MAX_CHANGES = 400

FirmAt = Callable[[str], "tuple[str, str] | None"]


def holds_address(name: str | None) -> bool:
    return bool(name) and "@" in name and ADDRESS.search(name) is not None


def beside_address(name: str) -> str | None:
    """The name printed beside the address, or None when the address was all there was."""
    text = " ".join(ADDRESS.sub(" ", name).split()).strip(" ,;:-/|<>()[]")
    words = [w for w in re.split(r"[^a-z0-9]+", text.lower()) if w and w not in FILLER]
    return text if any(len(w) > 1 for w in words) else None


def firms_by_domain(db) -> FirmAt:
    """domain -> (page slug, page name) of the firm most of its filings name, or None. One indexed read a domain."""
    from build_firm_domains import is_personal  # noqa: PLC0415 (it loads the workbook readers)
    seen: dict[str, tuple[str, str] | None] = {}

    def firm_at(domain: str) -> tuple[str, str] | None:
        if domain in seen:
            return seen[domain]
        firm = None
        if not is_personal(domain):
            try:
                rows = rows_of(db.execute(
                    "SELECT f.page_slug, e.name, SUM(f.filings) FROM firm_email_domains f JOIN perm_entities e "
                    "ON e.kind = 'attorney' AND e.slug = f.page_slug WHERE f.domain = ? "
                    "GROUP BY f.page_slug, e.name ORDER BY 3 DESC, 1", [domain]))
            except Exception as exc:  # noqa: BLE001 (a database before the first domains build)
                if not missing_table(exc):
                    raise
                rows = []
            firms = [(str(s), str(n), int(c or 0)) for s, n, c in rows if n and not holds_address(str(n))]
            if firms and firms[0][2] * 2 > sum(f[2] for f in firms):
                firm = firms[0][:2]
        seen[domain] = firm
        return firm

    return firm_at


_shared: FirmAt | None = None


def shared_firm_at(domain: str) -> tuple[str, str] | None:
    """The loaders' lookup: the configured database, opened only once a file prints an address. With no database set
    (a parser run alone) no domain is known. A read that fails raises: a load never guesses between two names."""
    global _shared
    if _shared is None:
        _shared = firms_by_domain(Database()) if db_setting("url", required=False) else (lambda _domain: None)
    return _shared(domain)


def printed_employer(name: str | None) -> str | None:
    """An employer's name as printed, or None where the field held only an address."""
    return beside_address(name) if holds_address(name) else name


def printed_firm(name: str | None, firm_at: FirmAt | None = None) -> str | None:
    """A firm's name as printed; the known firm's for an address at its domain; None for any other address."""
    if not holds_address(name):
        return name
    beside = beside_address(name)
    if beside:
        return beside
    firm = _firm_of(name, firm_at or shared_firm_at)
    return firm[1] if firm else None


def _firm_of(name: str, firm_at: FirmAt) -> tuple[str, str] | None:
    domains = {a.rsplit("@", 1)[1].lower() for a in ADDRESS.findall(name)}
    firms = {f for f in (firm_at(d) for d in sorted(domains)) if f}
    return firms.pop() if len(firms) == 1 else None


# Tables whose firm slug is the firm's PAGE; the other programs' files keep the slug of the printed name.
PAGE_SLUG_TABLES = ("perm_cases", "perm_cases_history")


def stop_if_many(changes: int) -> None:
    if changes > MAX_CHANGES:
        raise RuntimeError(f"{changes:,} stored names read as an address, over {MAX_CHANGES}: the rule needs looking at, "
                           "nothing written")


class StoredNames:
    """Rows stored with an address for a name: put right in memory as a builder reads them, then in the tables.

    `row` takes one (slug, name) pair as read and answers the pair to use; `write` updates the rows behind every pair
    that changed, each through the slug's own index."""

    def __init__(self, db):
        self.db = db
        self.firm_at = firms_by_domain(db)
        self.changes: dict[tuple, tuple[str | None, str | None]] = {}

    def fixed(self, table: str, kind: str, name: str) -> tuple[str | None, str | None]:
        """(slug, name) to hold in place of an address."""
        nobody = "" if table in PAGE_SLUG_TABLES else None  # db_migrate.py's own word for no page
        if kind == "employer":
            new = printed_employer(name)
            return (slugify(new) if new else nobody), new
        new = printed_firm(name, self.firm_at)
        firm = _firm_of(name, self.firm_at) if new and not beside_address(name) else None
        if table in PAGE_SLUG_TABLES:
            return (firm[0] if firm else slugify(new) if new else nobody), new
        return (slugify(new) if new else nobody), new

    def row(self, table: str, name_col: str, slug_col: str, slug, name) -> tuple:
        if not holds_address(None if name is None else str(name)):
            return slug, name
        kind = "employer" if name_col.startswith("employer") else "firm"
        new = self.fixed(table, kind, str(name))
        self.changes[(table, name_col, slug_col, slug, name)] = new
        return new

    def write(self) -> Counter:
        """Rows changed, by table. A table whose slug has no index is left alone and counted as `unread`.
        Too many changes raise before the first one."""
        stop_if_many(len(self.changes))
        from lib_withheld import reads_by_index  # noqa: PLC0415
        done: Counter = Counter()
        ask = lambda sql, args: dicts_of(self.db.execute(sql, args))  # noqa: E731
        for (table, name_col, slug_col, slug, name), (new_slug, new_name) in self.changes.items():
            where = f"{slug_col} = ? AND {name_col} = ?"
            plan = reads_by_index(ask, f"SELECT 1 FROM {table} WHERE {where}", [slug, name], (table,))
            if plan is None:
                continue
            if not plan:
                done["unread"] += 1
                continue
            res = self.db.execute(f"UPDATE {table} SET {slug_col} = ?, {name_col} = ? WHERE {where}",
                                  [new_slug, new_name, slug, name])
            done[table] += affected(res)
        return done


def affected(res: dict) -> int:
    return int((((res or {}).get("response") or {}).get("result") or {}).get("affected_row_count") or 0)


def fix_cases(db, table: str, name_col: str, slug_col: str | None, rows: Iterable, stored: StoredNames) -> int:
    """Put right the rows read as (case_number, name), each by its case number. Too many names raise before the first."""
    rows = address_rows(rows)
    stop_if_many(len({name for _, name in rows}))
    n = 0
    for case_number, name in rows:
        slug, new = stored.fixed(table, "employer" if name_col.startswith("employer") else "firm", str(name))
        sets, args = [f"{name_col} = ?"], [new]
        if slug_col:
            sets.append(f"{slug_col} = ?")
            args.append(slug)
        n += affected(db.execute(f"UPDATE {table} SET {', '.join(sets)} WHERE case_number = ? AND {name_col} = ?",
                                 [*args, case_number, name]))
    return n


def address_rows(rows: Iterable) -> list[tuple]:
    """The rows read as (case_number, name) whose name holds an address."""
    return [(c, n) for c, n in rows if holds_address(None if n is None else str(n))]


# Everything kept by a page's slug: (table, slug column, kind column or None, the kinds whose pages it holds).
PAGE_ROWS = (
    ("perm_entity_alias", "slug", "kind", ("employer", "attorney")),
    ("perm_entity_alias", "target_slug", "kind", ("employer", "attorney")),
    ("perm_entity_pending", "slug", "kind", ("employer", "attorney")),
    ("perm_entity_facets", "slug", "kind", ("employer", "attorney")),
    ("perm_history_entity_facets", "slug", "kind", ("employer", "attorney")),
    ("firm_email_domains", "page_slug", None, ("attorney",)),
    ("firm_ranks", "slug", None, ("attorney",)),
    ("h1b_employer_ranks", "slug", None, ("employer",)),
)
FACET_KEY = "kind = ? AND slug = ? AND facet = ? AND pos = ? AND label = ?"


def remove_address_pages(db, listed: dict[str, Iterable], yes: bool = False) -> Counter:
    """The stored rows of the pages an address named, and an address's lines in other pages' lists (`listed`: table ->
    rows of (kind, slug, facet, pos, label)), counted by table. Nothing is deleted unless `yes`.

    A person runs this, by hand, after reading the counts: no sweep, timer or release calls it. The site leaves these
    rows out of every read meanwhile (convex/lib/withheldNames.ts)."""
    pages = [(str(k), str(s)) for k, s, n in rows_of(db.execute(
        "SELECT kind, slug, name FROM perm_entities WHERE kind IN ('employer', 'attorney') AND instr(name, '@') > 0"))
        if holds_address(str(n))]
    if len(pages) > MAX_PAGES:
        raise RuntimeError(f"{len(pages):,} pages read as an address, over {MAX_PAGES}: the rule needs looking at, nothing removed")
    done: Counter = Counter()

    def take(table: str, where: str, args: list) -> None:
        try:
            if yes:
                done[table] += affected(db.execute(f"DELETE FROM {table} WHERE {where}", args))
            else:
                done[table] += int(rows_of(db.execute(f"SELECT COUNT(*) FROM {table} WHERE {where}", args))[0][0] or 0)
        except Exception as exc:  # noqa: BLE001 (a table not built yet)
            if not missing_table(exc):
                raise

    gone = set(pages)
    for table, rows in listed.items():
        for kind, slug, facet, pos, label in rows:
            # A line on one of the pages themselves is counted with that page.
            if holds_address(label) and (str(kind), str(slug)) not in gone:
                take(table, FACET_KEY, [kind, slug, facet, int(pos), label])
    for kind, slug in pages:
        for table, slug_col, kind_col, kinds in PAGE_ROWS:
            if kind in kinds:
                take(table, f"{slug_col} = ?" + (f" AND {kind_col} = ?" if kind_col else ""), [slug, kind] if kind_col else [slug])
        # Last, so a run cut off part way finds the page again.
        take("perm_entities", "kind = ? AND slug = ?", [kind, slug])
    return done

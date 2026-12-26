#!/usr/bin/env python3
"""lib_address_names.py: an email address is never a firm's or an employer's name, in a file, a live answer, a stored
row or a page. Every address here is made up, at example.com and its kind."""
from __future__ import annotations

import contextlib
import io
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_employer_map as bem  # noqa: E402
import lib_address_names as lan  # noqa: E402
from db_migrate_public import prior_maps  # noqa: E402
from ingest_flag_disclosure import normalise_row  # noqa: E402
from lib_db import rows_of  # noqa: E402
from lib_sqlite_shim import SplitSqlite  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"{'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f": {got!r} (want {want!r})"))
    if not ok:
        FAILED.append(name)


CASE_TABLES = ("perm_cases", "perm_cases_history", "pwd_cases", "seasonal_cases", "lca_cases", "lca_cases_history")
FIRM = "Harbor Example LLP"


def seed() -> SplitSqlite:
    db = SplitSqlite()
    db.script([
        "CREATE TABLE perm_entities (kind TEXT, slug TEXT, name TEXT, merge_key TEXT, total INTEGER, PRIMARY KEY (kind, slug))",
        "CREATE TABLE perm_entity_alias (kind TEXT, slug TEXT, target_slug TEXT)",
        "CREATE TABLE firm_email_domains (page_slug TEXT, domain TEXT, program TEXT, filings INTEGER, firm_filings INTEGER)",
        "CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, employer_name TEXT)",
    ])
    for t in CASE_TABLES:
        db.script([
            f"CREATE TABLE {t} (case_number TEXT PRIMARY KEY, received_date TEXT, decision_date TEXT, "
            "employer_name TEXT, employer_slug TEXT, attorney_name TEXT, attorney_slug TEXT, status TEXT)",
            f"CREATE INDEX {t}_att ON {t} (attorney_slug, decision_date)"])
        # One table with no index on the employer's slug: its rows are left alone and counted.
        if t != "seasonal_cases":
            db.script([f"CREATE INDEX {t}_emp ON {t} (employer_slug, decision_date)"])
    for kind, slug, name, n in (
            ("attorney", "harbor-example", FIRM, 90), ("attorney", "jane-harbor-example-com", "jane@harbor-example.com", 3),
            ("attorney", "cafe-the-example", "Law @ The Example", 4), ("employer", "pat-example-com", "pat@example.com", 1),
            ("employer", "widgets", "Example Widgets Inc", 8)):
        db.execute("INSERT INTO perm_entities VALUES (?,?,?,?,?)", [kind, slug, name, name.lower(), n])
    db.execute("INSERT INTO perm_entity_alias VALUES ('attorney','old-spelling','jane-harbor-example-com')")
    for page, domain, n in (("harbor-example", "harbor-example.com", 90), ("jane-harbor-example-com", "harbor-example.com", 3),
                            ("harbor-example", "shared-example.com", 5), ("cafe-the-example", "shared-example.com", 5),
                            ("harbor-example", "gmail.com", 50)):
        db.execute("INSERT INTO firm_email_domains VALUES (?,?,'perm',?,90)", [page, domain, n])
    return db


def put(db, table: str, number: str, employer: str, emp_slug: str, firm: str | None, firm_slug: str | None) -> None:
    db.execute(f"INSERT INTO {table} VALUES (?,?,?,?,?,?,?,?)",
               [number, "2025-01-02", "2025-06-03", employer, emp_slug, firm, firm_slug, "certified"])


def row(db, table: str, number: str) -> list:
    return list(rows_of(db.execute(
        f"SELECT employer_name, employer_slug, attorney_name, attorney_slug, status FROM {table} WHERE case_number = ?", [number]))[0])


def main() -> int:
    for printed, want in json.loads((HERE / "fixtures/address_names.json").read_text())["cases"]:
        check(f"fixture: {printed!r}", lan.printed_employer(printed), want)
    check("an empty field stays empty", (lan.printed_employer(None), lan.printed_firm("")), (None, ""))

    db = seed()
    at = lan.firms_by_domain(db)
    check("a known firm's domain is that firm", lan.printed_firm("Jane@Harbor-Example.com", at), FIRM)
    check("a domain two firms share evenly names neither", lan.printed_firm("jane@shared-example.com", at), None)
    check("personal mail names nobody, whatever the table says", lan.printed_firm("jane@gmail.com", at), None)
    check("an unknown domain names nobody", lan.printed_firm("jane@example.net", at), None)
    check("the name beside an address wins", lan.printed_firm("Pier Example PC, jane@harbor-example.com", at), "Pier Example PC")

    # The files' readers, with the loaders' shared lookup.
    lan._shared = at
    rec = {"case": "I-200-25001-000001", "status": "Certified", "decision": "2025-06-03", "employer": "pat@example.com",
           "attorney": "jane@harbor-example.com"}
    r = normalise_row(rec, [], "LCA.xlsx", 2025)
    check("a file's row: no employer named, the firm its domain is",
          (r["employer_name"], r["employer_slug"], r["attorney_name"], r["attorney_slug"]), (None, None, FIRM, "harbor-example-llp"))
    long = "x" * 140 + "@harbor-example.com"
    check("an address longer than the column is still one", normalise_row({**rec, "attorney": long}, [], "f", 2025)["attorney_name"], FIRM)

    # A load reads the pages held now: an address page holds no slug, and nothing carries or refuses over it.
    slugs, keys = prior_maps([("attorney", "jane@harbor-example.com", "jane-harbor-example-com", "k", None),
                              ("employer", "Example Widgets Inc", "widgets", "example widgets", None)])
    check("a page an address named isn't a page the load must keep", (slugs, sorted(keys)),
          ({"employer": {"Example Widgets Inc": "widgets"}}, ["employer"]))

    # Rows stored before the rule.
    put(db, "perm_cases", "G-1", "pat@example.com", "pat-example-com", "jane@harbor-example.com", "jane-harbor-example-com")
    put(db, "perm_cases", "G-2", "Example Widgets Inc", "widgets", "sam@example.net", "")
    put(db, "perm_cases_history", "A-1", "Example Widgets Inc", "widgets", "jane@harbor-example.com", "")
    put(db, "pwd_cases", "P-1", "pat@example.com", "pat-example-com", "sam@example.net", "sam-example-net")
    put(db, "lca_cases", "I-1", "Example Widgets Inc", "widgets", "jane@harbor-example.com", "jane-harbor-example-com")
    put(db, "lca_cases", "I-2", "Cafe @ The Example", "cafe", FIRM, "harbor-example-llp")
    put(db, "seasonal_cases", "H-1", "pat@example.com", "pat-example-com", None, None)
    db.execute("INSERT INTO perm_case_status VALUES ('G-9', 'pat@example.com')")
    db.execute("INSERT INTO perm_case_status VALUES ('G-8', 'Cafe @ The Example')")
    db.execute("CREATE TABLE perm_entity_facets (kind TEXT, slug TEXT, facet TEXT, pos INTEGER, key TEXT, label TEXT, n INTEGER)")
    for pos, (facet, label) in enumerate((("attorney", "jane@harbor-example.com"), ("attorney", FIRM), ("city", "a@example.com"))):
        db.execute("INSERT INTO perm_entity_facets VALUES ('employer', 'widgets', ?, ?, 'k', ?, 1)", [facet, pos, label])
    held = {t: rows_of(db.execute(f"SELECT COUNT(*) FROM {t}")) for t in CASE_TABLES}

    stored = lan.StoredNames(db)
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        spellings = bem.read_sources(db, stored)
        firms = bem.read_firm_sources(db, stored)
        firm_rows, _ = bem.plan_firms(firms, bem.read_firm_pages(db))
        bem.put_names_right(db, stored)
    check("no employer is read under an address", sorted(spellings), ["cafe", "widgets"])
    check("the firm's filings count under the firm", dict(firms["harbor-example-llp"]), {FIRM: 2})
    check("and its spelling reaches its page alone", [x[:2] for x in firm_rows], [["harbor-example-llp", "harbor-example"]])

    check("a PERM case: whole, no employer named, the firm its page", row(db, "perm_cases", "G-1"),
          [None, "", FIRM, "harbor-example", "certified"])
    check("a PERM case whose firm nobody knows", row(db, "perm_cases", "G-2"),
          ["Example Widgets Inc", "widgets", None, "", "certified"])
    check("an older PERM case with no page", row(db, "perm_cases_history", "A-1")[2:4], [FIRM, "harbor-example"])
    check("a wage request", row(db, "pwd_cases", "P-1")[:4], [None, None, None, None])
    check("an LCA keeps the slug of the printed name", row(db, "lca_cases", "I-1")[2:4], [FIRM, "harbor-example-llp"])
    check("an at sign in a business name is left alone", row(db, "lca_cases", "I-2")[:2], ["Cafe @ The Example", "cafe"])
    check("a table with no index on the slug is never scanned", row(db, "seasonal_cases", "H-1")[0], "pat@example.com")
    check("and the log says so", "unread 1" in said.getvalue(), True)
    check("DOL's live record", rows_of(db.execute("SELECT employer_name FROM perm_case_status ORDER BY case_number")),
          [["Cafe @ The Example"], [None]])
    check("no case is lost", {t: rows_of(db.execute(f"SELECT COUNT(*) FROM {t}")) for t in CASE_TABLES}, held)
    check("the log prints counts and no address", "@" in said.getvalue(), False)

    def stands() -> list:
        return [rows_of(db.execute(f"SELECT COUNT(*) FROM {t}"))[0][0] for t in
                ("perm_entities", "perm_entity_alias", "perm_entity_facets", "firm_email_domains")]
    check("the run deletes nothing: the pages, their redirects, lists and domains stand", stands(), ["5", "1", "3", "5"])

    again = io.StringIO()
    with contextlib.redirect_stdout(again):
        bem.put_names_right(db, lan.StoredNames(db))
    check("a second pass finds nothing", again.getvalue(), "")

    # DOL's live record is read a slice at a time, and the slices leave no row out.
    bem.CASE_WINDOW = 1
    db.execute("INSERT INTO perm_case_status VALUES ('G-7', 'sam@example.org')")
    check("every slice is read", [x[0] for x in bem.by_case_windows(db, "perm_case_status", "employer_name")], ["G-7", "G-8"])

    # The command a person runs: counts alone, then the rows.
    counted = io.StringIO()
    with contextlib.redirect_stdout(counted):
        bem.address_pages_command(db, False)
    check("without --yes it counts", "would remove: firm_email_domains 1, perm_entities 2, perm_entity_alias 1, perm_entity_facets 1" in counted.getvalue(), True)
    check("and deletes nothing", stands(), ["5", "1", "3", "5"])
    with contextlib.redirect_stdout(counted):
        bem.address_pages_command(db, True)
    check("with --yes the rows go", stands(), ["3", "0", "2", "4"])
    check("a city's line and the real firm's stay", rows_of(db.execute("SELECT label FROM perm_entity_facets ORDER BY pos")), [[FIRM], ["a@example.com"]])
    check("the pages an address named are gone, the rest stand",
          sorted(x[0] for x in rows_of(db.execute("SELECT slug FROM perm_entities"))), ["cafe-the-example", "harbor-example", "widgets"])
    check("the command prints no address", "@" in counted.getvalue(), False)

    def stopped_by(run) -> str:
        try:
            run()
        except RuntimeError as e:
            return str(e)
        return ""

    # A rule gone wrong: hundreds of names at once, split over the two kinds of read, and nothing is written.
    half = lan.MAX_CHANGES // 2 + 1
    for i in range(half):
        put(db, "pwd_cases", f"P-9{i:03}", f"e{i}@example.com", f"e{i}-example-com", None, None)
        db.execute("INSERT INTO perm_case_status VALUES (?, ?)", [f"G-9{i:03}", f"e{i}@example.com"])
    many = lan.StoredNames(db)
    bem.read_sources(db, many)
    addresses = lambda t: rows_of(db.execute(f"SELECT COUNT(*) FROM {t} WHERE instr(employer_name, '@example.com') > 0"))[0][0]  # noqa: E731
    said_no = stopped_by(lambda: bem.put_names_right(db, many))
    check("too many names stop the run before the first write",
          (bool(said_no), "@" in said_no, addresses("pwd_cases"), addresses("perm_case_status")), (True, False, str(half), str(half)))
    names = [(f"G-8{i:03}", f"f{i}@example.com") for i in range(lan.MAX_CHANGES + 1)]
    check("fix_cases stops by itself", bool(stopped_by(lambda: lan.fix_cases(db, "perm_case_status", "employer_name", None, names, many))), True)
    for i in range(half):
        many.changes[("lca_cases", "employer_name", "employer_slug", f"g{i}", f"g{i}@example.com")] = (None, None)
    check("and so does write", (bool(stopped_by(many.write)), addresses("pwd_cases")), (True, str(half)))

    for i in range(lan.MAX_PAGES + 1):
        db.execute("INSERT INTO perm_entities VALUES ('employer', ?, ?, '', 1)", [f"e{i}", f"e{i}@example.com"])
    said_no = stopped_by(lambda: lan.remove_address_pages(db, {}, True))
    check("hundreds of such pages stop the command, nothing removed",
          (bool(said_no), "@" in said_no, rows_of(db.execute("SELECT COUNT(*) FROM perm_entities WHERE slug LIKE 'e%'"))),
          (True, False, [[str(lan.MAX_PAGES + 1)]]))
    print(f"{len(FAILED)} failure(s)")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())

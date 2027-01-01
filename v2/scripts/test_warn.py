#!/usr/bin/env python3
"""The California WARN parser, against the report as published on Sep 8 2026.

    python3 scripts/test_warn.py

Columns are resolved by header name, so the check that matters is the count
and the fields of a known row: a column the state renames would otherwise
land as None and read as a quiet Tuesday.
"""
from __future__ import annotations

import csv
import io
import os
import sys
import warnings
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_warn import fallback, page_matcher, prune, CA_PAGE, PRUNE_MIN_COVERAGE, TX_DATA_PAGE, TX_PAGE, _cmp, _site, assign_ids, cover_key, prune_plan, rank_of, sponsor_matcher, SMALL_EXACT, BUSIER_BY, BUSY_FLOOR, parse_california, parse_new_york, parse_texas, parse_texas_api, parse_washington_page, write  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.join(HERE, "fixtures", "ca_warn_2026-09-08.xlsx")
TX_FIXTURE = os.path.join(HERE, "fixtures", "tx_warn_2026-09-09.xlsx")
TX_API_FIXTURE = os.path.join(HERE, "fixtures", "tx_warn_portal_2026-09-09.json")
NY_FIXTURE = os.path.join(HERE, "fixtures", "ny_warn_2026-09-09.csv")
WA_FIXTURE = os.path.join(HERE, "fixtures", "wa_warn_page_2026-09-09.html")


def check(cond: bool, msg: str, failures: list[str]) -> None:
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        failures.append(msg)


def main() -> int:
    f: list[str] = []
    warnings.simplefilter("ignore")
    rows = parse_california(open(FIXTURE, "rb").read())
    ca = rows
    check(len(rows) == 192, f"192 notices in the Sep 8 2026 report (got {len(rows)})", f)
    dates = sorted(r["notice_date"] for r in rows)
    check(dates[0] == "2026-06-26" and dates[-1] == "2026-09-02", f"notice dates run 2026-06-26 to 2026-09-02 (got {dates[0]} to {dates[-1]})", f)
    mc = next((r for r in rows if r["company"].startswith("McDonald")), None)
    check(mc is not None, "the McDonald's row is present", f)
    if mc:
        check(mc["notice_date"] == "2026-06-30" and mc["effective_date"] == "2026-09-01", "its notice and effective dates parse as ISO", f)
        check(mc["employees"] == 2 and mc["kind"] == "Closure Permanent" and mc["county"] == "Los Angeles County", "its count, kind and county are read by header name", f)
        check(mc["industry"].startswith("72"), "its industry carries the NAICS prefix", f)
    check(all(isinstance(r["employees"], int) or r["employees"] is None for r in rows), "employee counts are integers or absent", f)
    ids = [r["id"] for r in rows]
    check(len(set(ids)) == len(ids), "ids are unique", f)
    check(ids == [r["id"] for r in parse_california(open(FIXTURE, "rb").read())], "ids are stable across parses", f)

    # Texas: the yearly spreadsheet, columns by name, no layoff/closure kind.
    tx = parse_texas(open(TX_FIXTURE, "rb").read())
    check(len(tx) == 96, f"Texas fixture parses 96 notices, got {len(tx)}", f)
    check(tx[0]["company"] == "Keystone Tower Systems" and tx[0]["notice_date"] == "2026-09-04" and tx[0]["effective_date"] == "2026-11-02", "Texas first row: company and both dates", f)
    check(tx[0]["employees"] == 79 and tx[0]["county"] == "Gray" and tx[0]["kind"] is None and tx[0]["state"] == "TX", "Texas first row: count, county, no kind", f)
    check(len({r["id"] for r in tx}) == len(tx), "Texas ids are unique", f)
    check([r["id"] for r in tx] == [r["id"] for r in parse_texas(open(TX_FIXTURE, "rb").read())], "Texas ids are stable across parses", f)
    try:
        parse_texas(b"<html>challenge</html>")
        check(False, "Texas refuses a challenge page", f)
    except ValueError as e:
        check("challenge" in str(e), "Texas names the challenge page in its refusal", f)
    # New York: the Tableau CSV, headers with stray spaces.
    ny = parse_new_york(open(NY_FIXTURE, "rb").read())
    check(len(ny) == 8, f"New York fixture parses 8 notices, got {len(ny)}", f)
    check(ny[0]["company"] == "420 Park FB LLC" and ny[0]["notice_date"] == "2026-04-06" and ny[0]["effective_date"] == "2026-07-06", "New York first row: company, notice date, start date", f)
    check(ny[0]["kind"] == "Closure, Permanent" and ny[0]["employees"] == 42 and ny[0]["county"] == "New York", "New York first row: kind, count, county", f)
    check(len({r["id"] for r in ny}) == len(ny), "New York ids are unique", f)
    # The dashboard's "Index" column is a position, not an id: later postings
    # sort in ahead of a notice and renumber it, and with Index in the hash
    # every shift minted a second row. Renumbering the column must leave every
    # id where it was.
    raw = open(NY_FIXTURE, "rb").read().decode("utf-8-sig")
    lines = list(csv.reader(io.StringIO(raw)))
    ix = [h.strip().lower() for h in lines[0]].index("index")
    for row in lines[1:]:
        row[ix] = str(int(row[ix]) + 100)
    buf = io.StringIO()
    csv.writer(buf).writerows(lines)
    shifted = parse_new_york(buf.getvalue().encode())
    check([r["id"] for r in shifted] == [r["id"] for r in ny], "renumbering New York's Index column leaves every id unchanged", f)
    check(ny[0]["posted_date"] == "2026-05-26", "New York rows carry the date New York posted them", f)
    # Washington: one grid page, received date as the notice date, PDF link as the source.
    wa = parse_washington_page(open(WA_FIXTURE, encoding="utf8").read())
    check(len(wa) == 15, f"Washington page parses 15 notices, got {len(wa)}", f)
    check(wa[0]["company"] == "Gilbert Orchards, Inc." and wa[0]["notice_date"] == "2026-09-03" and wa[0]["effective_date"] == "2026-11-22", "Washington first row: company, received and start dates in ISO", f)
    check(wa[0]["employees"] == 518 and wa[0]["kind"] == "Layoff, Permanent" and wa[0]["county"] == "Yakima, Franklin and Grant Counties", "Washington first row: count, kind, location", f)
    check(wa[0]["source_url"].startswith("https://fortress.wa.gov/esd/file/WARN/Public/DownloadFile.aspx"), "Washington row links its notice PDF", f)
    check(all(r["notice_date"] <= wa[0]["notice_date"] for r in wa), "Washington page is newest-first", f)
    check(all(r["state"] in ("TX", "NY", "WA") for r in tx + ny + wa), "every new-state row carries its state", f)

    # THE ID COMPONENT A PARSER FORGETS TO NAME IS INVISIBLE. assign_ids reads
    # one private key, `_extra`, and pops it. A parser that emits a different
    # name (as parse_california once emitted `_address`)
    # keeps that key AND silently drops its component from the hash, so every
    # id changes and the next load writes a duplicate of every row: California
    # went to 384 rows for 192 notices. A leftover underscore key is the tell.
    for label, parsed_rows in (("California", ca), ("Texas", tx), ("New York", ny), ("Washington", wa)):
        leftover = sorted({k for r in parsed_rows for k in r if k.startswith("_")})
        check(not leftover, f"{label} leaves no leftover private key (found {leftover})", f)
        check(all(r.get("id") for r in parsed_rows), f"{label} gives every row an id", f)
        check(len({r["id"] for r in parsed_rows}) == len(parsed_rows), f"{label} ids are unique", f)
    a, b = (
        {"state": "XX", "notice_date": "2026-01-01", "company": "A", "effective_date": None, "county": None, "employees": 1, "_extra": "one"},
        {"state": "XX", "notice_date": "2026-01-01", "company": "A", "effective_date": None, "county": None, "employees": 1, "_extra": "two"},
    )
    ids = [r["id"] for r in assign_ids([a, b])]
    check(ids[0] != ids[1], "two rows differing only in _extra get different ids", f)

    # libSQL hands integers back as strings, so the change check has to put
    # both sides through the same shape or nothing ever matches and every row
    # is rewritten on every run while the log says "wrote 566".
    check(_cmp("42", "acme") == _cmp(42, "acme"), "a stored string count equals the parsed int", f)
    check(_cmp(None, None) == _cmp("", None), "an absent count and an empty one agree", f)
    check(_cmp(42, "acme") != _cmp(43, "acme"), "a real count change is still seen", f)
    check(_cmp(42, None) != _cmp(42, "acme"), "a newly matched sponsor is still seen", f)

    # THE TWO TEXAS SOURCES MUST AGREE ON A NOTICE'S IDENTITY. The open data
    # portal is the automatic feed and the yearly spreadsheet is the top-up for
    # the most recent weeks; if the same notice hashed differently from each,
    # every overlapping week would accumulate a duplicate. Texas revised
    # FreshRealm from 176 to 161 between the two, which is exactly why the
    # worker count is not part of the identity.
    api = parse_texas_api(open(TX_API_FIXTURE, "rb").read())
    check(len(api) == 69, f"Texas portal fixture parses 69 notices, got {len(api)}", f)
    by_id = {r["id"] for r in api}
    shared = [r for r in tx if r["notice_date"] <= max(x["notice_date"] for x in api)]
    matched = len({r["id"] for r in shared} & by_id)
    check(matched >= 69, f"the spreadsheet and the portal agree on {matched} of the notices they share", f)
    fresh_sheet = next(r for r in tx if "FreshRealm" in r["company"])
    fresh_api = next(r for r in api if "FreshRealm" in r["company"])
    check(fresh_sheet["id"] == fresh_api["id"], "a revised worker count does not change a notice's id", f)
    check(fresh_sheet["employees"] != fresh_api["employees"], "the two sources really do disagree on that count", f)

    # A STALER SOURCE MUST NOT OVERWRITE A FRESHER ONE. The weekly portal run
    # reverted the spreadsheet's corrected count every time until write()
    # started comparing ranks: the two-writers flip-flop, the same one the
    # bulletin ingest guards against.
    check(rank_of(TX_PAGE) > rank_of(TX_DATA_PAGE), "the agency spreadsheet outranks the open data portal", f)
    check(rank_of("") == rank_of("https://edd.ca.gov/anything"), "a single-source state has one flat rank", f)
    check(all(r["source_url"].startswith("https://edd.ca.gov/") for r in rows), "every row cites EDD", f)
    # A SNAPSHOT LOAD PRUNES WHAT THE SOURCE NO LONGER LISTS, AND ONLY THAT.
    # New York's file is its whole current-year list, so a held row it no
    # longer carries is a duplicate or a withdrawn notice. Three things must
    # hold: an orphan inside the load's date range goes, a row older than the
    # file stays, and a truncated download deletes nothing.
    load = [
        {"id": "new-a", "company": "Acme", "notice_date": "2026-03-01"},
        {"id": "new-b", "company": "Beta", "notice_date": "2026-06-01"},
    ]
    held = [
        ("new-a", "Acme", "2026-03-01"),
        ("new-b", "Beta", "2026-06-01"),
        ("old-a", "Acme", "2026-03-01"),       # the same notice under a stale id
        ("hist-z", "Zeta", "2025-11-30"),     # older than the file: history
    ]
    stale, cov = prune_plan(held, load)
    check(stale == ["old-a"], f"the prune removes the stale id and nothing else (got {stale})", f)
    check(cov == 1.0, f"a re-keyed load still reads full coverage by company and date (got {cov})", f)
    wide = [(f"k{i}", f"Co{i}", "2026-04-01") for i in range(20)] + [("new-a", "Acme", "2026-03-01"), ("new-b", "Beta", "2026-06-01")]
    stale, cov = prune_plan(wide, load)
    check(stale == [] and cov < PRUNE_MIN_COVERAGE, f"a load covering {cov:.0%} of what is held is treated as truncated and prunes nothing", f)
    check(prune_plan(held, []) == ([], 0.0), "an empty load prunes nothing", f)
    # A reader that changes how it reads a name must still recognise its own old rows. Wisconsin's old reader kept
    # the markup that followed a company's name and the state respelled two names (Nov 11 2026); the new reader's
    # clean rows then covered 88% of the range, the prune stood down, and 16 notices were held twice.
    relabelled = [
        {"id": "n1", "company": "TJ Hale", "notice_date": "2026-02-25"},
        {"id": "n2", "company": "Polaris, Inc.", "notice_date": "2026-04-21"},
        {"id": "n3", "company": "Air Wisconsin Airlines LLC (ATW)", "notice_date": "2025-09-05"},
        {"id": "n4", "company": "Air Wisconsin Airlines LLC (MKE)", "notice_date": "2025-09-05"},
    ]
    dirty = [
        ("o1", 'TJ Hale<br/></a><a><em style="font-size: 0.9em;">Update 1</em>', "2026-02-25"),
        ("o2", "Polaris Inc.", "2026-04-21"),
        ("o3", "Air Wisconsin Airlines LLC (ATW)<br/></a>", "2025-09-05"),
        ("n4", "Air Wisconsin Airlines LLC (MKE)", "2025-09-05"),
    ]
    stale, cov = prune_plan(dirty, relabelled)
    check(cov == 1.0, f"old rows with markup after the name, or other punctuation, still count as covered (got {cov})", f)
    check(stale == ["o1", "o2", "o3"], f"and their stale ids are the ones pruned (got {stale})", f)
    apart = prune_plan([("x", "Air Wisconsin Airlines LLC (GRB)", "2025-09-05")], relabelled)
    check(apart[1] == 0.0, f"a different site of the same company is a different notice (got {apart})", f)

    # The site: display only, so two notices one company filed the same day
    # for different sites stop printing identically. Never part of the id.
    check(_site("17030 Green Drive  City of Industry CA 91745") == "17030 Green Drive, City of Industry CA 91745", "the double-space street/city gap becomes a comma", f)
    check(_site("Flushing,  NY") == "Flushing, NY", "a comma already before the gap is not doubled", f)
    check(_site(None) is None and _site("   ") is None, "an absent or blank site is None", f)
    mc = next((r for r in ca if r["company"].startswith("McDonald")), None)
    check(mc is not None and mc["site"] == "17030 Green Drive, City of Industry CA 91745", "California's site is its Address column", f)
    check(all(r["site"] and "  " not in r["site"] for r in ca), "every California row carries a site with no double spaces", f)
    check(tx[0]["site"] == "Pampa", "Texas's site is the city", f)
    tp = parse_texas_api(open(TX_API_FIXTURE, "rb").read())
    check(tp[0]["site"] == "Frisco", "the Texas portal's site is its city_name", f)
    check(ny[0]["site"] == "420 Park Ave S, New York, NY, 10016", "New York's site is the impacted site address", f)
    check(all(r["site"] is None for r in wa), "Washington has no site field; its location stays in county", f)
    check([r["id"] for r in ny] == [r["id"] for r in parse_new_york(open(NY_FIXTURE, "rb").read())], "adding the site did not move a New York id", f)
    check(_cmp(42, "acme", None) != _cmp(42, "acme", "100 Park Ave, New York, NY, 10017"), "a held row without a site reads as changed, so it is filled once", f)
    check(_cmp("42", "acme", "x") == _cmp(42, "acme", "x"), "the string/int normalisation still holds with a site", f)

    # write(), against a fake database that records what it is told.
    class FakeDb:
        def __init__(self, held_rows, cols):
            self.held_rows, self.cols, self.sql = held_rows, cols, []

        def script(self, stmts):
            pass

        def execute(self, sql, args=None):
            self.sql.append((sql, args or []))
            cell = lambda v: {"type": "null"} if v is None else {"type": "text", "value": str(v)}
            if sql.startswith("PRAGMA"):
                rows = [[cell(i), cell(c)] for i, c in enumerate(self.cols)]
            elif sql.startswith("SELECT"):
                rows = [[cell(v) for v in h] for h in self.held_rows]
            else:
                rows = []
            return {"response": {"result": {"rows": rows}}}

    all_cols = ["id", "state", "notice_date", "effective_date", "company", "kind", "employees", "county",
                "industry", "employer_slug", "source_url", "fetched_at", "site"]
    base = {"state": "CA", "notice_date": "2026-03-05", "effective_date": None, "company": "Acme", "kind": None,
            "county": "X", "industry": None, "employer_slug": None}
    row = dict(base, id="a", employees=5, source_url=CA_PAGE, site="1 Main St, Town CA 90000")
    db = FakeDb([("a", "5", None, CA_PAGE, None)], all_cols)
    n = write(db, [row], "CA")
    ins = [q for q, _ in db.sql if q.startswith("INSERT")]
    check(n == 1 and len(ins) == 1 and "fetched_at, site)" in ins[0], "a held row gaining a site is rewritten, through an INSERT that names its columns", f)
    check(len(next(a for q, a in db.sql if q.startswith("INSERT"))) == 13, "the INSERT carries 13 values, the site last", f)
    db = FakeDb([("a", "5", None, CA_PAGE, "1 Main St, Town CA 90000")], all_cols)
    check(write(db, [row], "CA") == 0 and not any(q.startswith(("INSERT", "UPDATE")) for q, _ in db.sql), "an unchanged row with its site writes nothing", f)
    tx_row = dict(base, state="TX", id="t", employees=176, source_url=TX_DATA_PAGE, site="Austin")
    db = FakeDb([("t", "161", None, TX_PAGE, None)], all_cols)
    n = write(db, [tx_row], "TX")
    upd = [(q, a) for q, a in db.sql if q.startswith("UPDATE")]
    check(n == 1 and not any(q.startswith("INSERT") for q, _ in db.sql), "the portal still cannot overwrite the spreadsheet's row", f)
    check(len(upd) == 1 and "site IS NULL" in upd[0][0] and upd[0][1] == ["t", "Austin", "t"], "but it fills the site the spreadsheet's row lacks, and only the site", f)
    db = FakeDb([], all_cols[:-1])
    write(db, [], "CA")
    check(any(q == "ALTER TABLE warn_notices ADD COLUMN site TEXT" for q, _ in db.sql), "a live table without the column gets it added", f)
    # The employer pages a load moved: their render is kept 30 days, so the loader names them for the refresh.
    moved = Counter()
    db = FakeDb([("a", "5", "old-co", CA_PAGE, "1 Main St, Town CA 90000")], all_cols)
    write(db, [dict(row, employees=6, employer_slug="new-co")], "CA", moved)
    check(moved == Counter({"old-co": 1, "new-co": 1}), "a notice that changed names the page it left and the page it joined", f)
    moved = Counter()
    write(FakeDb([("a", "5", "acme-co", CA_PAGE, "1 Main St, Town CA 90000")], all_cols),
          [dict(row, employer_slug="acme-co")], "CA", moved)
    check(not moved, "a notice the state repeats as held moves no page", f)
    moved = Counter()
    pdb = FakeDb([("a", "Acme", "2026-03-05", "acme-co"), ("b", "Beta", "2026-03-06", "beta-co")], all_cols)
    n = prune(pdb, [dict(base, id="a2", company="Acme", notice_date="2026-03-05"),
                    dict(base, id="b", company="Beta", notice_date="2026-03-06")], "CA", moved)
    check(n == 1 and moved == Counter({"acme-co": 1}), "a notice the state no longer lists names the page it leaves", f)
    # A tiny namesake gives way to the company people mean (Oct 6 2026: Washington's
    # "Amazon" notice had matched a one-filing "AMAZON").
    m = sponsor_matcher([
        ("amazon com services", "amazon-com-services-llc", 2271), ("amazonia foods", "amazonia-foods", 9999),
        ("acme widgets", "acme-widgets", 5000), ("acme", "acme", 50), ("tiny corp", "tiny-corp", 15),
        ("tiny", "tiny", 2), ("amazon", "amazon", 1),
    ])
    check(m("amazon") == "amazon-com-services-llc", "a one-filing exact match gives way to the busiest same-name employer", f)
    check(m("acme") == "acme", "an exact match with 30 or more filings stays, however busy a namesake is", f)
    check(m("tiny") == "tiny", "a namesake that isn't ten times busier and past 100 filings doesn't take the notice", f)
    check(m("nobody") is None, "no exact match still means no sponsor; the rule never adds a match", f)
    # The fallback: an employer with no PERM record has a page too.
    pm = page_matcher([("fresh farms", "fresh-farms-llc"), ("fresh farms", "fresh-farms-llc"),
                       ("twin co", "twin-co-ca"), ("twin co", "twin-co-tx")])
    check(pm("fresh farms") == "fresh-farms-llc", "a notice no PERM sponsor matches reaches a no-PERM employer's page", f)
    check(pm("twin co") is None, "a key that leads to two pages matches neither", f)
    check(pm("nobody") is None, "and no key still means no page", f)
    brand = page_matcher([("kaiser", "kaiser-pllc"), ("freshrealm", "freshrealm-inc"), ("blue cascade orchards", "bco")])
    check(fallback(brand, "Kaiser") is None, "a bare one-word brand links nothing: a small namesake isn't the company meant", f)
    check(fallback(brand, "FreshRealm, Inc.") == "freshrealm-inc", "a one-word name with its legal form links", f)
    check(fallback(brand, "Blue Cascade Orchards") == "bco", "a name of several words links without one", f)
    ts = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "lib", "api", "employerLookup.ts")).read()
    for name, val in (("SMALL_EXACT", SMALL_EXACT), ("BUSIER_BY", BUSIER_BY), ("BUSY_FLOOR", BUSY_FLOOR)):
        check(f"export const {name} = {val};" in ts, f"{name} matches the keyless lookup's ({val})", f)
    # The other names a notice prints: its legal name, a trade name its own words tie to it, no trailing "(US)".
    from lib_warn import legal_name, printed_names
    check(printed_names("Maplebear Inc. dba Instacart") == ["Maplebear Inc."], "a bare trade name of another word isn't read", f)
    for joined in ("Acme, Inc. d/b/a Acme Foods", "Acme, Inc. (DBA Zed LLC)", "Acme, Inc., doing business as Zed Co"):
        check(len(printed_names(joined)) == 2 and printed_names(joined)[0] == "Acme, Inc.", f"{joined!r} names both", f)
    for franchise in ("Greenwich Foods, LLC d/b/a McDonald's", "Tides Hospitality, LLC dba Hampton Inn & Suites", "Crews dba Lemonade"):
        check(len(printed_names(franchise)) == 1, f"{franchise!r}: the brand is someone else's page", f)
    check(printed_names("Juniper Networks (US)") == ["Juniper Networks"], "a trailing (US) is dropped", f)
    check(printed_names("Juniper (US) Networks") == [] and printed_names("Sandbar Grill") == [], "nothing else is read into a name", f)
    check(legal_name("SK hynix NAND Product Solutions Corp. dba Solidigm") == "SK hynix NAND Product Solutions Corp.", "the legal name", f)
    exact = sponsor_matcher([("zed", "zed", 1), ("zed labs", "zed-labs", 900)]).exact
    check(exact("zed") == "zed" and exact("zed la") is None, "another printed name takes its exact key, never a busier neighbour", f)
    import ingest_warn as iw
    # A notice that adds its site to the name finds the company's sponsor, and a franchise or a small namesake doesn't.
    at_site = sponsor_matcher([("google", "google-llc", 1617), ("intel", "intel-corporation", 900), ("kaiser", "kaiser-pllc", 1),
                               ("holiday inn", "holiday-inn", 40), ("outback", "outback", 50), ("scripps health", "scripps-health", 1)])
    for named, slug in (("Google (MP2)", "google-llc"), ("Google US-SVL-CRSM1265", "google-llc"), ("Google - 242", "google-llc"),
                        ("Intel Corporation - SC-1 3065 Bowers", "intel-corporation"), ("Scripps Health - Corporate 1", "scripps-health"),
                        ("Kaiser (393 E. Walnut St.)", None), ("Holiday Inn - Rosemont", None), ("Outback #4420", None), ("Google", None), ("Intel Corporation - WARN CANCELLED", None)):
        check(iw.site_match(at_site, named) == slug, f"the site in {named!r} is taken off only where it's the company's own", f)
    for printed, slug, same in (("ICS, LLC.", "ics-corporation", False), ("HITPS, LLC.", "hitps-llc", True), ("Kaiser", "kaiser-pllc", False), ("Google", "google-llc", True)):
        check(iw.same_company(at_site, printed, slug) is same, f"{printed!r} is {slug} only by its own form or its size", f)
    # The page map's read: only a missing table means "PERM sponsors only".
    real_q = iw.query_rows
    def q_map_fails(msg):
        def q(db, sql, *a):
            if "employer_page_map" in sql:
                raise RuntimeError(msg)
            return [("acme", "acme-inc", 50)]
        return q
    try:
        iw.query_rows = q_map_fails("HTTP 503")
        try:
            iw.match_employers(None, [{"company": "Acme"}])
            check(False, "a map read that fails for any other reason fails the run", f)
        except RuntimeError:
            check(True, "a map read that fails for any other reason fails the run", f)
        iw.query_rows = q_map_fails("SQLite error: no such table: employer_page_map")
        rows = [{"company": "Acme"}]
        check(iw.match_employers(None, rows) == 1 and rows[0]["employer_slug"] == "acme-inc",
              "before the map exists, PERM sponsors still match", f)
    finally:
        iw.query_rows = real_q
    # Washington reads back to SINCE on its first load and on its walk day,
    # and its last WA_DAYS otherwise (until Oct 27 2026 it never read history).
    import datetime as dt
    import warn_states as ws
    calls: list[tuple[int, int]] = []
    real_fetch, real_held = iw.fetch_washington, ws.HELD["lookup"]
    try:
        iw.fetch_washington = lambda days=iw.WA_DAYS, max_pages=iw.WA_MAX_PAGES: calls.append((days, max_pages)) or []
        day = dt.date(2026, 10, 27)
        walk = day + dt.timedelta(days=(ws.walk_day("WA") - day.weekday()) % 7 or 7)
        other = walk + dt.timedelta(days=1)
        ws.HELD["lookup"] = None
        iw.load_washington(None, other)
        back = (other - dt.date.fromisoformat(ws.SINCE)).days
        check(calls[-1] == (back, iw.WA_HISTORY_PAGES), f"nothing held: Washington reads back to {ws.SINCE}", f)
        ws.HELD["lookup"] = lambda st: {"x": {}} if st == "WA" else {}
        iw.load_washington(None, other)
        check(calls[-1] == (iw.WA_DAYS, iw.WA_MAX_PAGES), "rows held, not its walk day: the newest WA_DAYS only", f)
        iw.load_washington(None, walk)
        check(calls[-1][0] == (walk - dt.date.fromisoformat(ws.SINCE)).days, "its walk day: the whole history again", f)
    finally:
        iw.fetch_washington, ws.HELD["lookup"] = real_fetch, real_held
    # New York switched its dashboard's download off on Nov 27 2026: the CSV answers 404 and the workbook's own
    # record says allowDataAccess is false. That is the publisher's choice, a refusal; any other 404 is a failure.
    import urllib.error
    import ingest_warn as iw2
    real_fetch = iw2.fetch

    def fake(allowed):
        def go(url):
            if url == iw2.NY_CSV:
                raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)  # type: ignore[arg-type]
            return ('{"allowDataAccess": %s}' % ("true" if allowed else "false")).encode()
        return go
    try:
        iw2.fetch = fake(False)
        check(iw2.load_state("ny", None)[1] == "down", "New York's download switched off reads as a refusal, not a failure", f)
        iw2.fetch = fake(True)
        check(iw2.load_state("ny", None)[1] == "failed", "a 404 while downloads are allowed is still a failure", f)
    finally:
        iw2.fetch = real_fetch
    # Finished years (warn_history.py): the PDF prints some years' dates with spaced digits, New York dates an
    # amended notice by its first day, a current-file copy of a notice is kept once and a current file never prunes
    # a finished year.
    import warn_history as wh
    pdf = [["Notice Date", "Effective\nDate", "Received\nDate", "Company", "City", "No. Of\nEmployees", "Layoff/Closure"],
           ["06/22/2015", "0 3 / 2 5 / 2 0 16", "0 7 / 0 1 / 2 0 15", "Maxim", "San Jose", "1,150", "Closure Permanent"],
           ["Summary by Month", "", "", "", "", "", ""]]
    got = wh.parse_california_tables([pdf, pdf[1:]], "https://edd.ca.gov/x.pdf")
    check(len(got) == 2 and got[0]["effective_date"] == "2016-03-25" and got[0]["employees"] == 1150,
          "a PDF's spaced dates and counts read; later pages need no header", f)
    check(wh._ends_in("https://x/warn-report-for-7-1-25-to-6-30-26.pdf") == 2026, "a yearly PDF's last year is read from its name", f)
    ny = ('<table><tr><th>Company Name</th><th>Region</th><th>Date Posted</th><th>Notice Dated</th></tr>'
          '<tr><td><a href="/warn-acme">Acme</a></td><td>Western</td><td>12/31/2024</td>'
          '<td>7/9/2024 (Amended 10/28/2024)</td></tr></table>')
    n = wh.parse_new_york_list(ny, "https://dol.ny.gov/2024-warn-notices")[0]
    check(n["notice_date"] == "2024-07-09" and n["source_url"] == "https://dol.ny.gov/warn-acme" and n["county"] == "Western",
          "New York's list: the first notice day, the notice's own page, its region", f)
    old = {"id": "h", "company": "Acme, Inc.", "notice_date": "2026-07-01", "effective_date": "2026-09-01",
           "site": "1 Main St Town CA 90000"}
    now = {"id": "c", "company": "Acme Inc.", "notice_date": "2026-07-01", "effective_date": "2026-09-01",
           "site": "1 Main St, Town CA 90000"}
    check(wh.doubles([old], [now], cover_key) == {"h"}, "the current file's copy of a notice is the one kept", f)
    check(wh.doubles([old], [dict(now, site="2 Oak Ave, Town CA 90000")], cover_key) == set(),
          "two sites on one day are two notices", f)
    check(wh.doubles([dict(old, effective_date=None, site=None)], [now], cover_key) == {"h"},
          "a list that prints neither agrees with the file", f)
    check(wh.is_history("CA", "https://edd.ca.gov/x.pdf") and not wh.is_history("WA", "https://x/y.pdf"),
          "only California's PDFs and New York's lists are finished years", f)
    # The month, industry and state counts the layoffs page reads, on a made-up table.
    import json
    import sqlite3
    import ingest_warn as iw3
    mem = sqlite3.connect(":memory:")
    mem.execute("CREATE TABLE warn_notices (notice_date TEXT, industry TEXT, state TEXT, employees INTEGER)")
    mem.executemany("INSERT INTO warn_notices VALUES (?,?,?,?)", [
        ("2026-01-05", "Retail Trade", "CA", 10), ("2026-01", "Retail Trade", "CA", None),
        ("2026-02-02", "", "CA", 5), ("2026-02-03", None, "TX", 7), ("2026-02-04", "Utilities", "TX", 3)])
    kept: dict = {}
    real_query, real_write = iw3.query_rows, iw3.write_doc
    try:
        iw3.query_rows = lambda _db, sql, *a: mem.execute(sql).fetchall()
        iw3.write_doc = lambda _db, key, doc: kept.__setitem__(key, json.loads(json.dumps(doc)))
        n = iw3.write_industry_months(None)
    finally:
        iw3.query_rows, iw3.write_doc = real_query, real_write
    got = sorted(kept["warn_industry_months"]["rows"])
    want = [["2026-01", "Retail Trade", "CA", 2, 10], ["2026-02", "Utilities", "TX", 1, 3]]
    check(n == 2 and got == want, f"notices counted by month, industry and state, unnamed ones left out (got {got})", f)
    # Filings since a notice: counted from the notice's own day, and an employer no notice was matched to is left out.
    filed_db = sqlite3.connect(":memory:")
    filed_db.executescript(
        "CREATE TABLE data_freshness (dataset TEXT, as_of TEXT);"
        "CREATE TABLE warn_notices (employer_slug TEXT, notice_date TEXT);"
        "CREATE TABLE employer_page_map (page_slug TEXT, source_slug TEXT);"
        "CREATE TABLE perm_cases (case_number TEXT, employer_slug TEXT, received_date TEXT, decision_date TEXT);"
        "CREATE INDEX idx_pc_emp_dec_recv ON perm_cases (employer_slug, decision_date, received_date);"
        "CREATE TABLE perm_cases_history (case_number TEXT, employer_slug TEXT, received_date TEXT, decision_date TEXT);"
        "CREATE INDEX idx_pch_emp_dec_recv ON perm_cases_history (employer_slug, decision_date, received_date);"
        "CREATE TABLE perm_live_recent (case_number TEXT, employer_slug TEXT, filing_date TEXT);"
        "CREATE INDEX perm_live_recent_emp_case ON perm_live_recent (employer_slug, filing_date, case_number);")
    filed_db.execute("INSERT INTO data_freshness VALUES ('perm-case-status', '2026-12-20')")
    filed_db.executemany("INSERT INTO warn_notices VALUES (?,?)", [
        ("acme", "2026-03-10"), ("quiet", "2026-11-02"), ("monthly", "2026-12"), ("monthly", "2026-04"), (None, "2026-03-10")])
    filed_db.execute("INSERT INTO employer_page_map VALUES ('acme', 'acme-inc')")
    filed_db.executemany("INSERT INTO perm_live_recent VALUES (?,?,?)", [
        ("A1", "acme", "2026-03-09"), ("A2", "acme", "2026-03-10"), ("A3", "acme-inc", "2026-06-01"),
        ("M1", "monthly", "2026-04-30"), ("M2", "monthly", "2026-05-01")])
    # A case in a file and in the live list is one filing.
    filed_db.execute("INSERT INTO perm_cases VALUES ('A3', 'acme-inc', '2026-06-01', '2026-09-01')")
    real_query, real_write = iw3.query_rows, iw3.write_doc
    try:
        iw3.query_rows = lambda _db, sql, args=(): filed_db.execute(sql, args).fetchall()
        iw3.write_doc = lambda _db, key, doc: kept.__setitem__(key, json.loads(json.dumps(doc)))
        iw3.write_filed_since(None)
    finally:
        iw3.query_rows, iw3.write_doc = real_query, real_write
    got = kept["warn_filed_since"]["filed"]
    check(got["acme"] == {"2026-03-10": ["2026-03-10", 2]}, f"counted from the notice's own day, each case once (got {got.get('acme')})", f)
    check(got["quiet"] == {"2026-11-02": ["2026-11-02", 0]}, f"an employer with none says none (got {got.get('quiet')})", f)
    check(got["monthly"] == {"2026-04": ["2026-05-01", 1]}, f"a month alone counts from the next month, and not past the data (got {got.get('monthly')})", f)
    check(set(got) == {"acme", "quiet", "monthly"}, f"a notice no employer matched has no entry (got {sorted(got)})", f)
    from lib_warn import tidy_words
    check([tidy_words(k, None, None)[0] for k in ("Layoff, Permanent", "Permanent Layoff", "Layoff Unknown at this time", "Closing", "2", None)]
          == ["Layoff Permanent", "Layoff Permanent", "Layoff", "Closure", "2", None], "one spelling a layoff kind", f)
    check([tidy_words(None, c, None)[1] for c in ("Prince George’ s", "PRINCE GEORGE'S", "MCHENRY", "SUSQUEHANNA", "N/A", "Cook County")]
          == ["Prince George's", "Prince George's", "McHenry", "Susquehanna", None, "Cook County"], "one spelling a county, and no answer is none", f)
    check([tidy_words(None, None, i)[2] for i in ("31-33: Manufacturing", "72", "721110 - Hotels Except Casino Hotels and Motels", "Healthcare and Social Assistance", "N/A", "Software")]
          == ["Manufacturing", "Accommodation and Food Services", "Hotels (except Casino Hotels) and Motels", "Health Care and Social Assistance", None, "Software"],
          "an industry reads as Census's title for its code or its words", f)
    print("\nALL PASS" if not f else f"\n{len(f)} FAILURE(S)")
    return 1 if f else 0


if __name__ == "__main__":
    sys.exit(main())

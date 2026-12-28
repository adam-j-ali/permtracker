"""The community posts loader (scripts/ingest_community_posts.py): what it keeps, what it never keeps, what it refuses.

Every row here is made up. Run: python3 scripts/test_ingest_community_posts.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sqlite3
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import ingest_community_posts as icp  # noqa: E402
import lib_reported_cases as rc  # noqa: E402


class SqliteDb:
    """Enough of lib_db.Database for load(): execute and pipeline on a real SQLite, values as Hrana carries them."""

    def __init__(self):
        self.conn = sqlite3.connect(":memory:")

    def _run(self, sql: str, args: list) -> dict:
        cur = self.conn.execute(sql, args)
        rows = cur.fetchall()
        self.conn.commit()

        def enc(v):
            return {"type": "null"} if v is None else {"type": "integer" if isinstance(v, int) else "text", "value": str(v)}
        return {"response": {"result": {"cols": [{"name": d[0]} for d in (cur.description or [])],
                                        "rows": [[enc(v) for v in r] for r in rows]}}}

    def execute(self, sql: str, args=None) -> dict:
        return self._run(sql, list(args or []))

    def pipeline(self, reqs, **_) -> dict:
        def dec(a):
            return None if a["type"] == "null" else int(a["value"]) if a["type"] == "integer" else a["value"]
        return {"results": [self._run(r["stmt"]["sql"], [dec(a) for a in r["stmt"]["args"]]) for r in reqs]}


def row(**f) -> dict:
    base = {"source_id": "c123", "kind": "comment", "subreddit": "USCIS_EB3", "created_utc": "2026-11-04T15:00:00Z",
            "author_hash": "abc123def456", "category": "EB3", "priority_date": "2023-07-10", "receipt_date": "2026-03-06",
            "transfer_to_sfv_date": "2026-09-24", "approval_date": "2026-11-03", "ead_ap_date": "2026-05-01",
            "biometrics_date": "2026-03-31", "i485j_approval_date": None, "interview": "unknown",
            "quote_short": "approved today", "notes": "a note", "permalink": "/r/x/comments/1/y/c123/",
            "confidence": "high", "sfv_basis": "explicit"}
    return {**base, **f}


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    r = icp.reddit_record(row(), salt="s")
    check(r["source"] == "reddit" and r["key"] == "c123" and r["office"] == "SFV", "a Reddit row is a San Fernando record")
    check(r["category"] == "EB-3" and r["i485_receipt"] == "2026-03-06" and r["transfer"] == "2026-09-24", "its category and days")
    check(r["i485_decided"] == "2026-11-03" and r["i485_decision"] == "approved", "an approval day is an approval")
    check(r["ead"] == "2026-05-01" and r["biometrics"] == "2026-03-31", "the work permit and biometrics")
    check(r["as_of"] == "2026-11-04", "as of the day it was posted, an Eastern day")
    check(r["person"] != "abc123def456" and len(r["person"]) == 16, "the author link is salted again")
    check(icp.reddit_record(row(), salt="s")["person"] == r["person"], "the same person gets the same link")
    check(icp.reddit_record(row(), salt="t")["person"] != r["person"], "another salt gives another link")
    text = json.dumps(r)
    for never in ("approved today", "a note", "/r/x/", "abc123def456", "USCIS_EB3"):
        check(never not in text, f"never kept: {never}")
    rc.check_record({k: v for k, v in r.items() if v is not None})
    check(True, "the record passes the merge's own check")

    check(icp.reddit_record(row(category="EB2-NIW"), salt="s")["category"] == "EB-2 NIW", "EB2-NIW is EB-2 NIW")
    check(icp.reddit_record(row(category="unknown"), salt="s")["category"] is None, "an unknown category is left blank")
    check(icp.reddit_record(row(category="family"), salt="s")["category"] == "Family", "a family case is marked as one")
    check(icp.reddit_record(row(approval_date="2026"), salt="s")["i485_decided"] is None, "a year alone is no day")
    check(icp.reddit_record(row(transfer_to_sfv_date="2026-09"), salt="s")["transfer"] == "2026-09", "a month is kept")
    check(icp.reddit_record(row(approval_date=None), salt="s")["i485_decision"] is None, "no approval day: no decision")
    check(icp.reddit_record(row(transfer_to_sfv_date="9/24/2026"), salt="s")["transfer"] is None, "a date it can't read is dropped")

    rows, counts = icp.prepare([row(), row(source_id="c124", author_hash="zzz"), row(source_id="c124")], salt="s")
    check(len(rows) == 2 and counts["repeated_ids"] == 1, f"one row per post or comment: {counts}")
    try:
        icp.prepare([row(author_hash=None)], salt="s")
        check(False, "refuses a row with no author link")
    except ValueError:
        check(True, "refuses a row with no author link")
    try:
        icp.prepare([row()], salt="")
        check(False, "refuses an empty salt")
    except ValueError:
        check(True, "refuses an empty salt")

    # A chat post's record (_record): the readers outside this repository parse each post and hand its fields here, so
    # the record's key, its office and its category are made by this one function.
    def msg(i, text, sender="s1"):
        return {"id": i, "date": "2026-11-04T15:00:00+00:00", "sender": sender, "reply_to": None, "text": text}

    day = dt.date(2026, 11, 4)
    gc = {"i485_receipt": "2025-10-14", "i485_decided": "2026-11-03", "i485_decision": "approved"}
    rec = icp._record("a-chat", msg(1, "I-485 RD 10/14/2025, GC approved 11/03/2026"), day, {"kind": "i485"}, gc)
    check(rec["source"] == "telegram" and rec["key"] == "a-chat:1" and rec["person"] == "s1"
          and rec["as_of"] == "2026-11-04", f"a chat post is keyed by its chat and id, linked by the reader's salted sender: {rec}")
    check("I-485" not in json.dumps(rec), "no text kept")
    blank = icp._record("a-chat", msg(2, "PERM filed 3/4/2025"), day, {"kind": "perm"}, {"perm_filed": "2025-03-04", "perm_audit": ""})
    check(blank.get("perm_filed") == "2025-03-04" and "perm_audit" not in blank, "a step kept with an empty date is no date, never a refused post")
    check(icp.post_key("reddit", "USCIS_EB3", "c41") == "c41" and icp.post_key("whatsapp", "wa1", 7) == "wa1:7",
          "a Reddit item's key is its own id; any other post's is its chat and id")
    named = icp._record("USCIS_EB3", msg(51, "I-485 RD 10/14/2025, transferred to Santa Ana FO, GC approved 11/03/2026"),
                        day, {"kind": "mixed"}, gc, "reddit")
    check(named.get("office") == "SAA" and named["key"] == "51", f"a post naming its office counts there: {named}")
    perm_only = icp._record("a-chat", msg(52, "Perm certified today, my lawyer is near Tampa FO"), day, {"kind": "perm"},
                            {"perm_filed": "2025-01-02", "perm_decided": "2026-11-04", "perm_decision": "approved"})
    check("office" not in perm_only, f"a PERM post never gets an office: {perm_only}")
    kept = icp._record("an-office", msg(53, "I485 RD 10/14/2025 transferred to Tampa FO, GC approved 11/03/2026"), day,
                       {"kind": "i485", "office": "SFV"}, gc)
    check(kept.get("office") == "SFV", f"an office's own chat keeps its office: {kept}")
    marriage = icp._record("USCIS", msg(54, "Marriage based AOS. I-485 RD 10/14/2025, GC approved 11/03/2026"), day,
                           {"kind": "mixed"}, gc, "reddit")
    check(marriage.get("category") == "Family", f"a marriage case is marked Family: {marriage}")
    eb = icp._record("USCIS", msg(55, "Through PERM. After our marriage my wife joined as a derivative. I-485 RD "
                                      "10/14/2025, GC approved 11/03/2026"), day, {"kind": "mixed"}, gc, "reddit")
    check(eb.get("category") != "Family", f"an employment case that names a spouse isn't Family: {eb}")

    # The family timeline from the outside review (Dec 12 2026), parser to record: a mention of another petition ("given
    # for a pending EB-2 I-485") never sets this case's basis, by the parser or by a model's reading.
    import lib_post_dates as post_dates
    dec3 = dt.date(2026, 12, 3)
    tampa = ("10/01/2025 I-485 submitted\nBiometrics waived (given for a pending EB-2 I-485)\n04/22/2026 Interview at Tampa FO\n"
             "04/23/2026 I-130 approved\n05/09/2026 BG check update\n12/02/2026 Silent update\n12/03/2026 I-485 approved")
    for name, text in (("without", tampa), ("with", "PD 10/13/2022 I-130 submitted\n" + tampa)):
        fields = post_dates.read_post(text, dec3, "mixed", "mdy")
        rec = icp._record("wa1", msg(60, text), dec3, {"kind": "mixed"}, fields or {}, "whatsapp")
        check(rec.get("category") == "Family" and rec.get("office") == "TAM" and rec.get("i485_decided") == "2026-12-03"
              and "basis" not in rec, f"the Tampa timeline {name} its PD line is a family case at Tampa: {rec}")
    modeled = {"i485_receipt": "2025-10-01", "i485_decided": "2026-12-03", "i485_decision": "approved", "category": "EB-2"}
    rec = icp._record("wa1", msg(61, tampa), dec3, {"kind": "mixed"}, modeled, "whatsapp")
    check(rec.get("category") == "Family", f"a model's category taken from another petition's mention is dropped: {rec}")
    both = icp._record("USCIS", msg(62, "I-130 approved 04/23/2026. My EB-2 I-485 RD 10/01/2025, approved 12/03/2026"),
                       dec3, {"kind": "mixed"}, {**gc, "category": "EB-2"}, "reddit")
    check("category" not in both and both.get("basis") == "unclear",
          f"a family petition and an employment one, both its own: no category, its basis unclear: {both}")
    eb3 = icp._record("USCIS", msg(63, "EB-3 India. I-485 RD 10/14/2025, GC approved 11/03/2026"), day, {"kind": "mixed"},
                      {**gc, "category": "EB-3"}, "reddit")
    check(eb3.get("category") == "EB-3" and "basis" not in eb3, f"an employment case keeps its category: {eb3}")
    # An asylum case's "filed" and "approved" are the I-589's, in a chat about any other form: no day of it may join the
    # listed green card cases. An asylee's green card, or an EB case whose status is a pending asylum, is a green card case.
    asylum = "Filed 03/14/2023, biometrics 04/20/2023, interview 08/15/2026, approved 11/02/2026"
    for kind in ("i485", "perm", "mixed"):
        for text in (f"My asylum timeline: {asylum}", f"I-589. {asylum}. EAD approved 10/01/2023"):
            rec = icp._record("a-chat", msg(70, text), day, {"kind": kind, "office": "SFV"}, post_dates.read_post(text, day, kind, "mdy") or {})
            check(set(rec) == {"source", "key", "as_of", "person"}, f"an asylum case's post gives a {kind} chat no day and no office: {rec}")
    for text in ("Asylum approved in 2021. I-485 RD 10/14/2025, GC approved 11/03/2026",
                 "EB-2, my status is asylum pending. RD 10/14/2025, approved 11/03/2026", "RD 10/14/2025, approved 11/03/2026",
                 "We filed our green-card application, my spouse already had an asylum case. RD 10/14/2025, approved 11/03/2026"):
        check(icp._record("a-chat", msg(71, text), day, {"kind": "i485"}, gc).get("i485_decided") == "2026-11-03", f"still a green card case: {text}")
    try:
        icp._record("a-chat", msg(56, "x"), day, {"kind": "perm"}, {"perm_decided": "11/04/2026"})
        check(False, "refuses a field the merge can't read")
    except ValueError:
        check(True, "refuses a field the merge can't read")


    # Posts typed in by hand (Facebook groups): each row keeps only the merge's own fields, so the group's name, the
    # notes and anything else typed beside them never leave the machine they were typed on.
    def hand(**f) -> dict:
        base = {"source_id": "fb-1", "author_hash": "a1b2c3", "posted": "2026-11-18",
                "group": "EB3 India green card friends", "notes": "so happy, thanks everyone", "screenshot": "IMG_2041.png",
                "category": "eb3", "office": "Queens", "chargeability": "India", "priority_date": "2023-02-14",
                "i485_receipt": "2025-10-01", "interview": "2026-11-10", "i485_decided": "2026-11-18",
                "i485_decision": "approved"}
        return {**base, **f}

    def doc(*rows, source="facebook") -> dict:
        return {"meta": {"source": source, "typed": "2026-11-20"}, "rows": list(rows)}

    got, counts = icp.prepare_hand_read(doc(hand()), salt="s")
    fb = got[0]
    check(fb["source"] == "facebook" and fb["key"] == icp.person_link("post:fb-1", "s") and fb["as_of"] == "2026-11-18",
          f"a typed row is a Facebook record, keyed by its post's salted id, as of the day it was posted: {fb}")
    check(fb["person"] == icp.person_link("a1b2c3", "s") and fb["person"] != "a1b2c3", "its author link is salted again")
    check(fb["i485_receipt"] == "2025-10-01" and fb["interview"] == "2026-11-10" and fb["i485_decided"] == "2026-11-18"
          and fb["i485_decision"] == "approved" and fb["priority_date"] == "2023-02-14" and fb["chargeability"] == "India",
          "its dates, decision and country are kept")
    check(fb["category"] == "EB-3", f"a category written as the map's key reads as the merge's: {fb.get('category')}")
    check(fb["office"] == "QNS", f"an office written by name is its code (Queens is QNS): {fb.get('office')}")
    check(set(fb) <= set(rc.FIELDS) | {"source", "key", "person", "as_of"}, f"only the merge's fields: {sorted(fb)}")
    text = json.dumps(got)
    for never in ("EB3 India green card friends", "so happy", "IMG_2041", "a1b2c3", "group", "notes", "screenshot", "fb-1"):
        check(never not in text, f"never kept from a typed row: {never}")
    check(counts["rows"] == 1 and counts["records"] == 1, f"counted: {counts}")
    check(icp.prepare_hand_read(doc(hand(office="SFV")), salt="s")[0][0]["office"] == "SFV", "an office code stays")
    check(icp.prepare_hand_read(doc(hand(category="EB-2 NIW")), salt="s")[0][0]["category"] == "EB-2 NIW",
          "a category already in the merge's words stays")
    check("office" not in icp.prepare_hand_read(doc(hand(office="")), salt="s")[0][0], "a blank office is no office")
    h1b = {"source_id": "fb-2", "author_hash": "z9", "posted": "2026-04-02", "group": "H1B lottery 2026",
           "h1b_filed": "2026-03-20", "h1b_decided": "2026-04-01", "h1b_decision": "approved", "chargeability": "India",
           "nonimmigrant_status": "F-1 STEM OPT"}
    only_h1b = icp.prepare_hand_read(doc(h1b), salt="s")[0]
    check(only_h1b and only_h1b[0]["h1b_decided"] == "2026-04-01" and only_h1b[0]["nonimmigrant_status"] == "F-1 STEM OPT"
          and "office" not in only_h1b[0] and "group" not in only_h1b[0], f"an H-1B-only row is a record: {only_h1b}")

    def refused(what: str, d: dict, salt: str = "s") -> None:
        try:
            icp.prepare_hand_read(d, salt=salt)
            check(False, f"refuses {what}")
        except ValueError as e:
            check(True, f"refuses {what} ({str(e)[:70]})")

    refused("an office it can't name", doc(hand(office="Springfield")))
    refused("a source not read by hand", doc(hand(), source="reddit"))
    refused("a file that doesn't say its source", {"rows": [hand()]})
    refused("a category it doesn't know", doc(hand(category="EB-9")))
    refused("a repeated post", doc(hand(), hand(category="EB-2")))
    refused("a row with no author link", doc(hand(author_hash="")))
    refused("a row with no post id", doc(hand(source_id=None)))
    refused("a posted day it can't read", doc(hand(posted="11/18/2026")))
    refused("a date the merge can't read", doc(hand(interview="Nov 10")))
    refused("an empty salt", doc(hand()), salt="")
    # Only words from closed lists reach the merge from a typed row, so nothing typed beside a date (a name, a phone
    # number, a firm) can reach a page; and a value the build can't read never gets as far as the build.
    def one(**f) -> dict:
        return icp.prepare_hand_read(doc(hand(**f)), salt="s")[0][0]

    check(one(chargeability="Zimbabwe")["chargeability"] == "Zimbabwe", "a country with a US visa post is kept")
    check(one(chargeability="zimbabwe")["chargeability"] == "Zimbabwe", "a country is stored in its printed form")
    check(one(chargeability="ROW")["chargeability"] == "ROW", "rest of world stays as the merge reads it")
    check(one(chargeability="Ivory Coast")["chargeability"] == "Côte d'Ivoire", "a second name is the first name")
    check(one(chargeability="China")["chargeability"] == "China", "China is China, never Hong Kong")
    check(one(nonimmigrant_status="J-2")["nonimmigrant_status"] == "J-2", "a status on the list is kept")
    check(one(nonimmigrant_status="f-1 stem opt")["nonimmigrant_status"] == "F-1 STEM OPT",
          "a status is stored in its printed form")
    check(one(visa_available=True)["visa_available"] is True, "visa availability as true or false is kept")
    check(one(center="Texas")["center"] == "TSC", "a service center written by name is its code")
    refused("a free-text priority note", doc(hand(priority_note="PD Jan 2023, thanks Ravi at the firm")))
    refused("a country with words beside it", doc(hand(chargeability="India (wife Priya from Kerala)")))
    refused("a status with words beside it", doc(hand(nonimmigrant_status="H-1B with Acme, call me 555-0100")))
    refused("a visa availability that isn't true or false", doc(hand(visa_available="yes")))
    refused("a service center it can't name", doc(hand(center="Nebraska, my lawyer said")))
    refused("a journey of offices", doc(hand(office="NBC then Springfeld")))
    refused("a journey that ends somewhere it knows", doc(hand(office="Queens -> Springfield")))
    refused("a consulate step, which the consulate pages don't credit to Facebook groups",
            doc(hand(visa_issued="2026-10-01")))
    refused("a consulate post", doc(hand(post="Mumbai, met Officer Smith")))
    check("facebook" in icp.HAND_SOURCES and "terms" in (icp.__doc__ or ""),
          "Facebook is read by hand only, and the module says why no script reads it")

    # A source loaded by hand loads only when there are posts to add, so its freshness row has no maximum age and never
    # raises a staleness alarm; the readers' sources keep theirs.
    stamped: dict[str, dict] = {}

    def stamp(_db, dataset, **kw):
        stamped[dataset] = kw

    icp.stamp_sources(None, [{"source": "facebook", "key": "1"}, {"source": "facebook", "key": "2"},
                             {"source": "telegram", "key": "c:1"}, {"source": "reddit", "key": "3"},
                             {"source": "whatsapp", "key": "wa1:x"}], stamp=stamp)
    fbs = stamped.get("community-posts-facebook", {})
    check(fbs.get("max_age_days", 0) is None and fbs.get("source") == "https://www.facebook.com/groups"
          and fbs.get("cadence") == "by hand" and "2 reports" in fbs.get("note", ""),
          f"Facebook is stamped with no maximum age: {fbs}")
    check(stamped["community-posts-telegram"]["max_age_days"] == 1 and stamped["community-posts-reddit"]["max_age_days"] == 2,
          f"the readers keep their budgets: {stamped}")
    wa = stamped.get("community-posts-whatsapp", {})
    check(wa.get("max_age_days", 0) is None and wa.get("source") == "https://www.whatsapp.com" and "whatsapp" in icp.POST_SOURCES,
          f"WhatsApp's exported chats are a posts source, stamped with no maximum age: {wa}")

    # A group's shared sheet saved as a PDF (prepare --sheet-pdf, scripts/lib_forms_sheet.py) loads like the posts,
    # under its own source, each time the group posts a new version: its freshness row has no maximum age either.
    stamped.clear()
    icp.stamp_sources(None, [{"source": "tampa-whatsapp-sheet", "key": "1"}, {"source": "whatsapp-sheet-1a2b3c4d", "key": "1"}],
                      stamp=stamp)
    sheet = stamped.get("community-posts-tampa-whatsapp-sheet", {})
    check(sheet.get("max_age_days", 0) is None and sheet.get("cadence") == "when the group shares it"
          and "1 reports" in sheet.get("note", ""), f"a shared sheet is stamped with no maximum age: {sheet}")
    other = stamped.get("community-posts-whatsapp-sheet-1a2b3c4d", {})
    check(other.get("max_age_days", 0) is None and other.get("source") == "https://www.whatsapp.com",
          f"another group's sheet, found by the reader, is never a stopped daily job: {other}")

    # A sheet's new version replaces the last one's rows, so no one is counted twice across versions; across sources,
    # the merge joins a sheet's row to the same person's post.
    db = SqliteDb()
    icp.ensure_table(db)

    def sheet_row(key: str, receipt: str, bio: str, interview: str | None = None) -> dict:
        r = {"source": "tampa-whatsapp-sheet", "key": key, "as_of": "2026-12-10", "office": "TAM", "category": "Family",
             "i485_receipt": receipt, "biometrics": bio}
        return {**r, "interview": interview} if interview else r

    post_row = {"source": "whatsapp", "key": "wa1:m1", "person": "p1", "as_of": "2026-12-12", "office": "TAM",
                "i485_receipt": "2026-02-02", "biometrics": "2026-03-03", "interview": "2026-09-09"}
    v1 = [sheet_row("1", "2026-01-05", "2026-02-10"), sheet_row("2", "2026-02-02", "2026-03-03"),
          sheet_row("3", "2026-04-01", "2026-05-01", "2026-08-08"), sheet_row("5", "2026-03-01", "2026-04-04")]
    silent = {"source": "whatsapp", "key": "wa1:99", "person": "s9", "as_of": "2026-12-14"}
    check(icp.load(db, v1 + [post_row, silent]) == len(v1) + 1, "a record that says nothing of a case is never stored")
    # The updated sheet: a row added above the third person moves them down, the second person's interview came, and
    # the fifth row was taken out.
    v2 = [{**r, "as_of": "2026-12-14"} for r in (sheet_row("1", "2026-01-05", "2026-02-10"),
                                                 sheet_row("2", "2026-02-02", "2026-03-03", "2026-09-09"),
                                                 sheet_row("3", "2026-06-01", "2026-07-01"),
                                                 sheet_row("4", "2026-04-01", "2026-05-01", "2026-08-08"))]
    time.sleep(0.01)  # a later load is a later stamp: the rows it doesn't rewrite are the ones it removes
    icp.load(db, v2)
    stored = db.conn.execute(f"SELECT key, as_of, i485_receipt, interview FROM {icp.TABLE} WHERE source = ? ORDER BY key",
                             ["tampa-whatsapp-sheet"]).fetchall()
    check(stored == [(r["key"], "2026-12-14", r["i485_receipt"], r.get("interview")) for r in v2],
          f"the new version's rows replace every row of the last one: {stored}")
    check(db.conn.execute(f"SELECT count(*) FROM {icp.TABLE} WHERE source = 'whatsapp'").fetchone()[0] == 1,
          "a sheet's load leaves the posts' rows alone")
    cases = rc.merge(v2 + [post_row])
    joined = [c for c in cases if {s["source"] for s in c["sources"]} == {"tampa-whatsapp-sheet", "whatsapp"}]
    check(rc.count_people(cases) == 4 and len(joined) == 1,
          f"the person in the sheet and in a post is counted once: {rc.count_people(cases)} people, {len(joined)} joined")
    try:
        icp.load(db, v2[:1])
        check(False, "a version that lost more than half the rows is refused")
    except RuntimeError:
        check(True, "a version that lost more than half the rows is refused, and the last one stays")
    check(rc.rank("tampa-whatsapp-sheet") == rc.SHEET_RANK, "a saved sheet ranks as a community sheet in the merge")
    check(icp.sheet_args("tampa-whatsapp-sheet", "Tampa", "2026-12-10") == ("tampa-whatsapp-sheet", "TAM", "2026-12-10"),
          "the sheet's office by name is its code")

    def sheet_refused(what: str, *args) -> None:
        try:
            icp.sheet_args(*args)
            check(False, f"refuses {what}")
        except ValueError as e:
            check(True, f"refuses {what} ({str(e)[:70]})")

    # A reader's own source would replace that reader's rows on load, and its people could never join their own posts
    # (two rows of one source are two people), so a sheet never takes one.
    for taken in ("whatsapp", "telegram", "facebook", "reddit", "timeline", "visastats"):
        sheet_refused(f"the source {taken!r}, which another source owns", taken, "TAM", "2026-12-10")
    sheet_refused("a source name the merge can't read", "Tampa Sheet", "TAM", "2026-12-10")
    sheet_refused("an office no office answers to", "tampa-whatsapp-sheet", "Springfeld", "2026-12-10")
    sheet_refused("a day it can't read", "tampa-whatsapp-sheet", "TAM", "12/10/2026")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

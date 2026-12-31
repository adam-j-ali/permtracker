#!/usr/bin/env python3
"""The reported cases in the master search (lib_reported_steps): every step the figures time has its row and words, a
timeline shared on this site is never a row, and each row's days are the figures' own."""
from __future__ import annotations

import datetime as dt
import sys

import lib_reported_steps as st
import lib_reported_summary as rs
from lib_reported_cases import FIELDS

FAILED = []
TODAY = dt.date(2026, 12, 22)


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILED.append(what)


def case(cid: str = "c1", source: str = "reddit", shows: bool = True, adds_nothing: bool = False, **over) -> dict:
    return {**{f: None for f in FIELDS}, "id": cid, "shows": shows, "adds_nothing": adds_nothing,
            "sources": [{"source": source, "key": "k", "shows": shows}], **over}


# Every pair of dates the figures time is a step here, and no step here is one they don't.
theirs = {(d["from"], d["to"]) for d in (*rs.STEPS, *rs.PLACED_SIDE)}
ours = {(s["from"], s["to"]) for s in st.STEPS}
check(theirs == ours, f"the same steps as the figures: missing {sorted(theirs - ours)}, extra {sorted(ours - theirs)}")
check(len(rs.STATUS_STEPS) == 9 and not ours & {(d["from"], d["to"]) for d in rs.STATUS_STEPS},
      "a work permit from asylum, TPS or parole is no step of the search")
check(len({s["id"] for s in st.STEPS}) == len(st.STEPS), "each step has its own id")

# A figure's own name for a kind of a step ("i140-none-niw") finds that step and kind in the search.
by_id = {s["id"]: s for s in st.STEPS}
for d in (*rs.STEPS, *rs.PLACED_SIDE, *rs.CENTER_STEPS):
    also = st.ALSO_CALLED.get(d["id"], {"step": d["id"]})
    step = by_id.get(also["step"])
    check(bool(step) and (step["from"], step["to"]) == (d["from"], d["to"])
          and also.get("premium") == (d["premium"] or {None: None, "none": "regular"}.get(d.get("premium_is"), "premium")),
          f"{d['id']} is a step the search holds: {also}")

# Posted in public is a row; shared on this site, private or a repeat never is.
i485 = {"i485_receipt": "2026-01-05", "i485_decided": "2026-07-01", "i485_decision": "approved", "office": "SFV", "category": "EB-2"}
rows = st.step_rows([case(**i485)], TODAY)
check([(r["step"], r["days"], r["started"], r["finished"]) for r in rows] == [("i485-gc", 177, "2026-01-05", "2026-07-01")],
      f"one finished step, one row: {rows}")
check(rows[0]["office_name"] == st.OFFICES["SFV"] and rows[0]["category_code"] == "eb2" and rows[0]["found_in"] == "Reddit",
      "its place, category and where it was posted, in words")
for source in sorted(st.OWN_SOURCES):
    check(not st.step_rows([case(source=source, **i485)], TODAY), f"nothing from {source}, whose dates are never listed")
both = case(**i485)
both["sources"].append({"source": "timeline", "key": "t", "shows": True})
check(not st.step_rows([both], TODAY) and st.derived(both)["listed"] == 0, "nor a public post joined with one shared here")
hidden = case(**i485)
hidden["sources"].append({"source": "app", "key": "a", "shows": False})
got = st.derived(hidden)
check(got["listed"] == 1 and got["found_in"] == "Reddit", f"a private match leaves the public post as it was, unnamed: {got}")
denied = st.step_rows([case(**{**i485, "i485_decision": "denied"})], TODAY)
check([(r["step"], r["days"]) for r in denied] == [("i485-denied", 177)], f"a denial is its own step, never a green card: {denied}")
check(not st.step_rows([case(shows=False, **i485), case(adds_nothing=True, **i485)], TODAY), "a private case or a repeat is no row")
check(not st.step_rows([case(**{**i485, "i485_decided": "2027-01-05"})], TODAY), "a finish still ahead is no row")

# Premium: its own clock when it was asked for later, said, inferred, or not known.
def i140(**over) -> dict:
    base = {"i140_receipt": "2026-03-02", "i140_decided": "2026-06-12", "i140_decision": "approved", "category": "EB-2"}
    return next(r for r in st.step_rows([case(**{**base, **over})], TODAY) if r["step"] == "i140")


later = i140(premium="after filing", i140_premium_on="2026-06-01")
check((later["premium"], later["days"], later["started"]) == ("premium", 11, "2026-06-01"), f"an upgrade counts from its own day: {later}")
check(i140(premium="with filing", i140_decided="2026-03-12")["premium"] == "premium", "premium with filing")
check(i140(premium="none")["premium"] == "regular" and i140()["premium"] == "regular", "regular when said, or too long for premium")
check(i140(i140_decided="2026-03-12")["premium"] is None, "not said, and it could be either")
check(i140(category="EB-1A", premium="yes")["premium"] == "premium", "an EB-1A's premium is kept too")
for r, d in ((i140(premium="none"), "i140-regular"), (later, "i140-premium")):
    step = next(s for s in rs.STEPS if s["id"] == d)
    one = case(category="EB-2", i140_receipt="2026-03-02", i140_decided="2026-06-12", i140_decision="approved",
               premium="after filing" if d == "i140-premium" else "none", i140_premium_on="2026-06-01" if d == "i140-premium" else None)
    check(rs.spans([one], step) == [(dt.date.fromisoformat(r["finished"]), r["days"])], f"the days are the figure's own: {d}")

# A step with kinds is one row, under the kind given.
h4 = {"h4_ead_filed": "2026-01-05", "h4_ead_approved": "2026-04-05"}
check([r["step"] for r in st.step_rows([case(h4_ead_route="alone", **h4)], TODAY)] == ["h4-ead-alone"], "an H-4 work permit filed on its own")
check([r["step"] for r in st.step_rows([case(**h4)], TODAY)] == ["h4-ead"], "and one that doesn't say")

# Words for what people typed.
for raw, want in (("ROW", "Rest of the world"), ("75 COC", "On the 75-country visa pause list"), ("ROW-75 countries", "On the 75-country visa pause list"),
                  ("39 Countries", "On the travel ban list"), ("Not from 75. Not from 39", "Rest of the world"), ("South korea", "South Korea"),
                  ("Nigeria (Part of 39 countries)", "Nigeria"), ("g", None), ("NROW", None), ("None", None), (None, None), ("India", "India")):
    check(st.country_of(raw) == want, f"country {raw!r} is {want!r}: {st.country_of(raw)!r}")
for cat, line, want in (("EB-2 NIW", None, "eb2-niw"), ("EB-1A", None, "eb1a"), ("Family", "F2A", "family-f2a"), ("Family", "IR", "family-ir"),
                        ("Family", None, "family"), (None, None, "unsaid"), ("EB-2 NIW - planning to file", None, "eb2-niw"), ("EB-3 EW", None, "eb3-ew")):
    got = st.category_of({"category": cat, "family_line": line})
    check(got == want, f"category {cat} {line} is {want}: {got}")
check(st.post_name("ho-chi-minh-city") == "Ho Chi Minh City" and st.post_name("rio-de-janeiro") == "Rio de Janeiro" and st.post_name(None) is None,
      "a consulate's name from its slug")
check(st.found_in(["telegram", "discord-eb-aos", "la-fo-2026", "sfv-filers"]) == "Community sheet, Discord, Telegram", "a sheet's own name is never printed")
check([st.held_words(v) for v in ("H1b", "H-1B", "F1-STEM OPT", "F1/F2", "J1/J2", "L1A", "O1A", "L1 A/B", "E2S", "H1B1", "B1/B2", "H4", None)]
      == ["H-1B", "H-1B", "F-1 STEM OPT", "F-1/F-2", "J-1/J-2", "L-1A", "O-1A", "L-1 A/B", "E-2S", "H-1B1", "B-1/B-2", "H-4", None], "a held visa is written one way")
check([st.held_words(v) for v in ("O1 until 7/1/2026, C09 EAD used for I9", "H1B (COS from J1)", "EB-2", "TN", "UHP + TPS")]
      == ["O-1 until 7/1/2026, C09 EAD used for I9", "H-1B (COS from J-1)", "EB-2", "TN", "UHP + TPS"], "categories, forms and sentences are left")
check(st.country_of("Rest of World") == st.country_of("ROW") == "Rest of the world", "the rest of the world is one country line")

if FAILED:
    sys.exit(f"{len(FAILED)} failed")
print("all passed")

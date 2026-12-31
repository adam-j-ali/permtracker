"""The account updates read from posts (scripts/lib_post_updates.py): each update's day, form and code, and what gives
nothing. Every post here is made up, shaped like the ones people write.
Run: python3 scripts/test_lib_post_updates.py
"""
from __future__ import annotations

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lib_post_updates as pu  # noqa: E402

POSTED = dt.date(2026, 11, 20)
S = "I-485"


def main() -> int:
    failures = 0

    def check(text: str, want: list[tuple], kind: str = "i485", order: str = "mdy", posted: dt.date = POSTED) -> None:
        nonlocal failures
        got = [(u["on"][5:] if u["on"].startswith("2026") else u["on"], u["form"], u["code"])
               for u in pu.read_updates(text, posted, kind, order)]
        ok = got == want
        failures += not ok
        print(("  ok   " if ok else "  FAIL ") + text.replace("\n", " / ")[:90] + ("" if ok else f"  got {got}"))

    check("Got a silent update on 11/3 for my I-485", [("11-03", S, None)])
    check("SU 11/3, 11/18 and 11/19", [("11-03", S, None), ("11-18", S, None), ("11-19", S, None)])
    check("SU dates: 10/4, 10/30", [("10-04", S, None), ("10-30", S, None)])
    check("11/3: silent update\n11/18: FTA0", [("11-03", S, None), ("11-18", S, "FTA0")])
    check("11/3 SU, 11/18 FTA0", [("11-03", S, None), ("11-18", S, "FTA0")])
    check("FTA0 x2 on 10/4 and 10/30", [("10-04", S, "FTA0"), ("10-30", S, "FTA0")])
    check("3rd silent update today", [("11-20", S, None)])
    check("485 filed. Got an SU yesterday on my EAD", [("11-19", "I-765", None)])
    check("Today I got a soft update on 485", [("11-20", S, None)])
    check("SU on I-140 11/3", [("11-03", "I-140", None)])
    check("SU on 485 and EAD today", [("11-20", S, None), ("11-20", "I-765", None)])
    check("FTA0 and SU on 10/4", [("10-04", S, "FTA0")])
    check("H008 on 11/2, IAF 10/1", [("10-01", S, "IAF"), ("11-02", S, "H008")])
    check("FTAO 11/2", [("11-02", S, "FTA0")])
    check("API updated on 11/3", [("11-03", S, None)])
    check("updatedAt 2026-11-04", [("11-04", S, None)])
    check("SU 3/11", [("11-03", S, None)], order="dmy", posted=POSTED)
    check("RD 5/1/2025, biometrics 6/2/2025, SU 11/3", [("11-03", S, None)])
    check("Biometrics 10/4, FTA0 10/5", [("10-05", S, "FTA0")])
    check("SU on 11/3, approved 11/18", [("11-03", S, None)])
    check("Got SU 11/3, what does it mean?", [("11-03", S, None)])
    check("Mine: SU 11/3\nSpouse:\nSU 11/9", [("11-03", S, None)])
    check("SU on 11/3 for both me and my wife", [("11-03", S, None)])
    check("No RFE. SU today", [("11-20", S, None)])
    check("Silent updates: 11/4 (both), 11/16", [("11-04", S, None), ("11-16", S, None)])
    check("Silent updates - Aug 6, Aug 26, Sep 15", [("08-06", S, None), ("08-26", S, None), ("09-15", S, None)])
    check("Silent update: 11/3 on spouse's I-765", [])
    check("|11/03/2026|API update: FTA0|", [("11-03", S, "FTA0")])
    check("3rd FTO was 11/13", [("11-13", S, "FTA0")])
    check("485J approved. SU on 11/13", [("11-13", S, None)])
    check("I-140 approved, biometrics done. SU 11/13", [("11-13", S, None)])
    check("Today I had two silent updates", [("11-20", S, None)])
    check("I got a SU on the evening of 11/2", [("11-02", S, None)])
    check("11/13 was my one and only silent update", [("11-13", S, None)])
    check("Silent update for primary and derivatives on Sunday 11/15", [("11-15", S, None)])
    check("|Silent update 1:|2026-09-02T14:44:50.388Z|", [("09-02", S, None)])
    check("Silent updates on Nov,13", [("11-13", S, None)])
    check("SU on derivative 11/3", [])
    check("I did not get one but alot of poeple see silent update on 11/13", [])
    check("EAD filed too. Silent updates 11/13", [("11-13", S, None)])
    check("Principal and 2 dependents\nSU: Nov 11, Nov 19", [("11-11", S, None), ("11-19", S, None)])
    check("Last SU was from 11/13", [("11-13", S, None)])
    check("Silent update on 1-485 on 11/13", [("11-13", S, None)])
    check("11/13 2:30 PM - Silent Update", [("11-13", S, None)])
    check("Last silent update was nov13", [("11-13", S, None)])
    check("SU on 3rd and 13th Nov", [("11-03", S, None), ("11-13", S, None)])
    check("Recent silent updates:\n\n11/3, 11/13", [("11-03", S, None), ("11-13", S, None)])
    # Nothing: no day, a plan, a question, somebody else, an explanation, another form.
    check("I've had 5 silent updates", [])
    check("Got FTA0 twice", [])
    check("Silent update on Monday", [])
    check("When will I get FTA0?", [])
    check("Did anyone get a silent update today?", [])
    check("Waiting for FTA0 since 10/4", [])
    check("No silent update since 10/4", [])
    check("My wife got SU on 11/3", [])
    check("My friend got FTA0 on 11/3", [])
    check("Friend's case. SU 11/13", [])
    check("People are getting SUs today", [])
    check("A silent update means USCIS touched the case, FTA0 means database checks", [])
    check("If you get an SU on 11/3 don't worry", [])
    check("SU on my N-400 11/3", [])
    check("SU on I-539 today", [])
    check("My STEM OPT SU today", [])
    check("H-4 EAD SU today", [])
    check("asylum SU today", [])
    check("CEAC case updated 11/3", [], kind="consular")
    check("SU 12/25", [])  # after the post
    check("SU 3/2", [("03-02", S, None)])
    check("SU 1/2", [], posted=dt.date(2026, 12, 20))  # a year-less day too far back to place
    check("SU in October", [])
    # The account's own answer.
    check('{"formType": "I-485", "updatedAtTimestamp": "2026-11-15T17:00:00.000Z", "events": '
          '[{"eventCode": "IAF", "eventDateTime": "2026-09-01"}, {"eventCode": "FTA0", "eventDateTime": "2026-10-02"}]}',
          [("09-01", S, "IAF"), ("10-02", S, "FTA0"), ("11-15", S, None)])
    check('{"formType": "I-485", "updatedAtTimestamp": "2026-10-02T17:00:00.000Z", "events": '
          '[{"eventCode": "FTA0", "eventDateTime": "2026-10-02"}]}', [("10-02", S, "FTA0")])
    # A form the post doesn't say stays unsaid in a chat about several forms.
    check("SU today", [("11-20", None, None)], kind="mixed")
    # Every code the site knows is one the reader knows.
    if not ("FTA0" in pu.OBSERVED and len(pu.OBSERVED) > 20):
        print("  FAIL codes from accountCodes.ts")
        failures += 1
    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

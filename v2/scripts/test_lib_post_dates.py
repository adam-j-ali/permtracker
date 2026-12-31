"""The post reader (scripts/lib_post_dates.py): which dates a person's own post gives, and which it never guesses.

Every post here is made up, shaped like the ones people write in the PERM and green card chats.
Run: python3 scripts/test_lib_post_dates.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lib_post_dates as pd  # noqa: E402

POSTED = dt.date(2023, 10, 24)


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    def read(text: str, kind: str = "perm", posted: dt.date = POSTED, order: str = "mdy") -> dict | None:
        return pd.read_post(text, posted, kind, order)

    # The template people post when PERM is certified.
    r = read("PERM certified! Filing date: 11/29/2022 Approval date: 10/24/2023 Employer Initial: K State: FL")
    check(r == {"perm_filed": "2022-11-29", "perm_decided": "2023-10-24", "perm_decision": "approved"}, f"the template: {r}")
    r = read("My Perm approved Filing: 09/23/2022 State: TX Status: Approved Approval date: 8/18/23", posted=dt.date(2023, 8, 21))
    check(r == {"perm_filed": "2022-09-23", "perm_decided": "2023-08-18", "perm_decision": "approved"},
          f"a two-digit year, and the nearest label wins: {r}")
    r = read("Case number: A-22355-xxxxx PD: 12/21/2022 Status: Certified Approval Date: 12/5/2023", posted=dt.date(2023, 12, 5))
    check(r == {"perm_filed": "2022-12-21", "perm_decided": "2023-12-05", "perm_decision": "approved"},
          f"a case number isn't a date, and PD in a PERM chat is the filing day: {r}")
    r = read("PERM NOT Certified PD: 12/13/2022 Denial- 11/22/2023 Region: 1", posted=dt.date(2023, 11, 28))
    check(r == {"perm_filed": "2022-12-13", "perm_decided": "2023-11-22", "perm_decision": "denied"}, f"a denial: {r}")
    r = read("PERM Certified! Filing: 09/29/2022 Status: Approved Approval date : 07/18", posted=dt.date(2023, 7, 18))
    check(r == {"perm_filed": "2022-09-29", "perm_decided": "2023-07-18", "perm_decision": "approved"},
          f"an approval day without a year takes the post's year: {r}")
    r = read("my perm is certified today. I only know pd is 01/06/2023.", posted=dt.date(2024, 1, 12))
    check(r == {"perm_filed": "2023-01-06", "perm_decided": "2024-01-12", "perm_decision": "approved"}, f"'today' is the post's day: {r}")
    r = read("PERM Certified (I'm in tracker) Filing: 09/06/2022 State: IL Approval date : Don't know.")
    check(r == {"perm_filed": "2022-09-06", "perm_decision": "approved"}, f"certified with no day given: {r}")

    # What it never guesses.
    check(read("My PD is Dec 09. When it will be processed?") is None, "a question with a day and no year")
    check(read("My perm file date is 09/09/22, still waiting for approval.") is None, "one date and nothing decided")
    check(read("Is there anyone who filed on or before 09/09 waiting for results?") is None, "someone else's date in a question")
    check(read("Just heard from friend, 9/16 approved today.") is None, "a friend's case")
    check(read("10/27- Approved Region 5") is None, "a filing day without a year")
    check(read("Filing: 09/23/2022 Approval date: 08/18/2021") is None, "decided before it was filed: misread, so dropped")
    check(read("Filing: 05/06/2022 Approval: 10/04/2023", order="unknown") is None,
          "a day that reads both ways in a chat with no settled order")
    r = read("Filing: 25/06/2022 Approval: 24/10/2023", order="mdy")
    check(r == {"perm_filed": "2022-06-25", "perm_decided": "2023-10-24", "perm_decision": "approved"},
          f"a day over 12 settles the order for the whole post: {r}")
    r = read("Filing: 05/06/2022 Approval: 10/04/2023", order="dmy", posted=dt.date(2023, 4, 12))
    check(r == {"perm_filed": "2022-06-05", "perm_decided": "2023-04-10", "perm_decision": "approved"}, f"the chat's own order: {r}")
    check(read("Roundup: 09/21 approved 8/4, 09/22 approved 8/5, 09/23 approved 8/6, 09/24 approved 8/7") is None,
          "a roundup of other people's cases")
    check(read("Filing: 09/23/2022 Approval date: 12/18/2023") is None, "an approval after the post was written")
    check(read("Who all are waiting for approval ( FD Sep 3rd week - Sep 15-19)") is None, "people waiting, a week named")
    check(read("any Sep approvals after Sep 20th?") is None, "a question about other people's approvals")
    check(read("There is no Feb 2023 approval in DOL's data, which has the approvals in July 2023") is None,
          "talk about DOL's data")
    check(read("Assuming my PD is May 2023 and PERM is approved, when can I file the I-140?") is None, "a supposition")
    check(read("It's a DOL holiday today so wondering whether it was approved today") is None, "wondering")
    check(read("Today no approval with Oct 13th yet. Is it normal?") is None, "no approval yet")
    r = read("My i140 approved in July 2023. My h1 extension filed in premium and if h1 is denied what next", kind="perm")
    # Premium on the H-1 extension isn't the I-140's (Dec 8 2026: this read as an I-140 under premium).
    check(r == {"i140_decided": "2023-07", "i140_decision": "approved"},
          f"an H-1B denial isn't PERM's, and the H-1's premium isn't the I-140's: {r}")
    r = read("PERM certified! Filing: 09/29/2022 Approval date: 01/05")
    check(r == {"perm_filed": "2022-09-29", "perm_decision": "approved"},
          f"an approval day without a year from long before the post isn't placed in any year: {r}")

    r = read("my I 140 filed on Aug 7th 2023, it's approved on Feb 22nd 2024.", posted=dt.date(2024, 3, 3))
    check(r == {"i140_receipt": "2023-08-07", "i140_decided": "2024-02-22", "i140_decision": "approved"},
          f"'I 140' with a space is the I-140, and the approval after it is the I-140's too: {r}")
    r = read("My 140 PP filed on 12/4, approved on 12/12", posted=dt.date(2023, 12, 15))
    check(r == {"i140_decided": "2023-12-12", "i140_decision": "approved", "premium": "yes"},
          f"a bare '140' is the I-140, and its filing day needs a year: {r}")
    check(read("So if you get approved today and the filing date is FEB 23 you wait") is None, "'if you get approved today'")
    check(read("My PD 10/10/22, trying to see if my PERM approved by Aug 4") is None, "hoping for an approval")
    check(read("My pd is aug 22. I got denied aug 23, due to the Sunday ad") is None, "'aug 23' may be a year")
    r = read("Filled : 05/13/2023 Status :Approved Approval Date : 06/04/2024", posted=dt.date(2024, 6, 5))
    check(r == {"perm_filed": "2023-05-13", "perm_decided": "2024-06-04", "perm_decision": "approved"}, f"'Filled': {r}")
    r = read("Perm approved: FD - 5/11/23 Approved date - 6/10/24", posted=dt.date(2024, 6, 10))
    check(r == {"perm_filed": "2023-05-11", "perm_decided": "2024-06-10", "perm_decision": "approved"}, f"'FD': {r}")
    r = read("Date of application: 06/29/2023 Date of Approval: 08/17/2024", posted=dt.date(2024, 8, 17))
    check(r == {"perm_filed": "2023-06-29", "perm_decided": "2024-08-17", "perm_decision": "approved"},
          f"'Date of application': {r}")
    r = read("Filing 12/20/2022 Status : Approved Approval Notice: 11/29/2023", posted=dt.date(2023, 11, 29))
    check(r == {"perm_filed": "2022-12-20", "perm_decided": "2023-11-29", "perm_decision": "approved"},
          f"'Approval Notice': {r}")

    check(read("Perm certified: 7/14/23 Thank you all", posted=dt.date(2024, 8, 30)) is None,
          "a lone 'certified' day a year before the post is likely the filing day")
    check(read("At this pace my mid September perm will be approved in April 2025!", posted=dt.date(2024, 8, 15)) is None,
          "a guess about the future")
    r = read("Filing: 10/13/2022 Status: Approved Approval Date: 28-Aug-2023", posted=dt.date(2023, 8, 28))
    check(r == {"perm_filed": "2022-10-13", "perm_decided": "2023-08-28", "perm_decision": "approved"}, f"28-Aug-2023: {r}")
    r = read("Perm certified Submission date: 08-22-2023 Decision date: 12-01-2024", posted=dt.date(2024, 12, 4))
    check(r == {"perm_filed": "2023-08-22", "perm_decided": "2024-12-01", "perm_decision": "approved"},
          f"'Submission date': {r}")
    r = read("PERM Approved PD: 02/17/2023 Status: Approved Approval\uff1a03/21/24", posted=dt.date(2024, 3, 21))
    check(r == {"perm_filed": "2023-02-17", "perm_decided": "2024-03-21", "perm_decision": "approved"},
          f"a full-width colon: {r}")

    r = read("Perm certified Applied - 7th August 2023 Received - 13th November 2024", posted=dt.date(2024, 11, 13))
    check(r == {"perm_filed": "2023-08-07", "perm_decision": "approved"},
          f"'Received' in a PERM post is when the news came, never the filing day: {r}")
    r = read("Not sure but my employer filed my 140 and my PERM was certified on 09/25", posted=dt.date(2023, 10, 16))
    check(r == {"perm_decided": "2023-09-25", "perm_decision": "approved"}, f"the form named nearest wins: {r}")
    r = read("Perm certified PD-12/14/2022 Approval date- 11/17/2023", posted=dt.date(2023, 11, 17))
    check(r == {"perm_filed": "2022-12-14", "perm_decided": "2023-11-17", "perm_decision": "approved"},
          f"a hyphen against the date: {r}")
    r = read("Perm approved 01/26/2024. I140 premium submitted 02/16/2024. I140 approval received-02/22/2024",
             posted=dt.date(2024, 2, 22))
    check(r == {"perm_decided": "2024-01-26", "perm_decision": "approved", "i140_receipt": "2024-02-16",
                "i140_decided": "2024-02-22", "i140_decision": "approved", "premium": "yes"}, f"'approval received-': {r}")
    check(pd.parse_date("A-22355-12345", POSTED, "mdy") is None, "a case number")
    r = read("Case number: A-22355-xxxxx PD: 12/21/2022 Approval Date: 12/5/2023", posted=dt.date(2023, 12, 5))
    check(r == {"perm_filed": "2022-12-21", "perm_decided": "2023-12-05", "perm_decision": "approved"},
          f"still no date inside a case number: {r}")

    # The later steps.
    r = read("I-140 filed 02/03/2024 with PP, I140 approved 02/20/2024", kind="mixed", posted=dt.date(2024, 2, 21))
    check(r == {"i140_receipt": "2024-02-03", "i140_decided": "2024-02-20", "i140_decision": "approved", "premium": "yes"},
          f"the I-140: {r}")
    # Regular said in words (Dec 8 2026: "non-premium" holds the word premium, and read as premium; regular was never
    # recorded, so not one PERM-based report counted as regular).
    for text in ("I-140 regular processing (non-premium) filed 05/14/2026, approved 07/29/2026",
                 "I140 filed 05/14/2026 without premium, I140 approved 07/29/2026",
                 "I-140 filed 05/14/2026 no PP, I-140 approved 07/29/2026"):
        r = read(text, kind="mixed", posted=dt.date(2026, 7, 30))
        check(r is not None and r.get("premium") == "none" and r.get("i140_decided") == "2026-07-29", f"regular: {text!r} -> {r}")
    r = read("I-140 filed 03/03/2026 regular, upgraded to premium 05/01/2026, I-140 approved 05/12/2026", kind="mixed",
             posted=dt.date(2026, 5, 13))
    check(r is not None and r.get("premium") == "after filing", f"upgraded later is premium after filing: {r}")
    r = read("PD: 03/2023 EB2 I485 RD: 08/14/2025 Bio: 09/10/2025 EAD/AP approved: 01/05/2026 Transferred to SFV: 09/24/2026 "
             "GC approved 11/03/2026", kind="i485", posted=dt.date(2026, 11, 4))
    check(r == {"priority_date": "2023-03", "category": "EB-2", "i485_receipt": "2025-08-14", "biometrics": "2025-09-10",
                "ead": "2026-01-05", "ap": "2026-01-05", "transfer": "2026-09-24", "i485_decided": "2026-11-03",
                "i485_decision": "approved"}, f"an I-485 timeline: {r}")
    r = read("Interview scheduled: Dec 15, 2026. RD Aug 2025, NIW", kind="i485", posted=dt.date(2026, 11, 4))
    check(r == {"interview": "2026-12-15", "i485_receipt": "2025-08", "category": "EB-2 NIW"},
          f"an interview ahead of the post, a month alone: {r}")
    r = read("Received 2/3/2024, approved 6/1/2024", kind="mixed", posted=dt.date(2024, 6, 2))
    check(r is None, f"no form named in a chat about several forms: {r}")
    # An I-140 post in an I-485 chat: an I-485 has no premium processing, so "PP received" isn't an I-485 receipt.
    r = read("NIW Approval (PP + DIY)\nPD: Dec 05, 2025 (online filing)\n\nPP received: Dec 15, 2025\n\nDate approved: Feb 10, "
             "2026 (NSC)", kind="i485", posted=dt.date(2026, 2, 10))
    check(r is None or not any(k.startswith("i485") for k in r), f"an I-140 post read as an I-485 timeline: {r}")
    r = read("I-140 PP approved 12/01/2025. I485 RD 01/05/2026, approved 03/03/2026", kind="i485", posted=dt.date(2026, 3, 4))
    check(r is not None and r.get("i485_receipt") == "2026-01-05" and r.get("i485_decided") == "2026-03-03",
          f"an I-485 timeline that names the I-140's premium still reads: {r}")
    r = read("EB3 to EB2 interfile done. I485 RD 08/14/2025, approved 11/03/2026", kind="i485", posted=dt.date(2026, 11, 4))
    check(r is not None and "category" not in r, f"two categories in one post leave it blank: {r}")

    # Timelines written date first, each date taking the step after it.
    r = read("I-140 Approved!! PD: October 30, 2022 Oct 2022 - Perm filed Oct 2023 - Perm approved Feb 5 2024 - uscis "
             "received i140 Feb 13, 2024 - I-140 approved (Premium processing)", kind="mixed", posted=dt.date(2024, 2, 23))
    check(r == {"priority_date": "2022-10-30", "perm_filed": "2022-10", "perm_decided": "2023-10",
                "perm_decision": "approved", "i140_receipt": "2024-02-05", "i140_decided": "2024-02-13",
                "i140_decision": "approved", "premium": "yes"}, f"a date-first timeline: {r}")
    r = read("Sharing my timeline Nov 2: filed 140/485 concurrently with pp Nov 3: received by USCIS Nov 8: 140 approved "
             "Nov 10: 485 receipt arrives in mail", kind="mixed", posted=dt.date(2023, 11, 15))
    check(r == {"i140_decided": "2023-11-08", "i140_decision": "approved", "premium": "yes"},
          f"date first with colons; a day without a year for a filing is dropped: {r}")
    r = read("Filing: 09/23/2022 - Approval date: 8/18/23 - State: TX", posted=dt.date(2023, 8, 21))
    check(r == {"perm_filed": "2022-09-23", "perm_decided": "2023-08-18", "perm_decision": "approved"},
          f"a template with dashes between its fields stays label first: {r}")
    check(read("Sharing an update: my i-140 was sent to USCIS concurrently with i-485 on November 9, PP, the case was "
               "approved in November 16.", kind="mixed", posted=dt.date(2023, 11, 17)) is None,
          "'the case was approved' after both forms says nothing about which")
    check(read("Finally! My dependent's EAD changed to new card is being produced today. Biometrics date - Jan 17th",
               kind="mixed", posted=dt.date(2024, 3, 7)) is None, "a dependent's case")
    r = read("I485 RD: 08/14/2025 Green card produced: 11/05/2026", kind="i485", posted=dt.date(2026, 11, 6))
    check(r == {"i485_receipt": "2025-08-14", "card_made": "2026-11-05"}, f"the green card's production: {r}")
    r = read("I485 RD: 08/14/2025 Green card mailed: 11/09/2026", kind="i485", posted=dt.date(2026, 11, 10))
    check(r == {"i485_receipt": "2025-08-14", "card": "2026-11-09"}, f"mailed is no day the card was made: {r}")
    r = read("New card is being produced Feb 06, 2026", kind="i485", posted=dt.date(2026, 2, 6))
    check(r is None, f"a card's making alone is never a report: {r}")
    r = read("I485 RD: 08/14/2025 Green card ordered: 11/05/2026", kind="i485", posted=dt.date(2026, 11, 6))
    check(r == {"i485_receipt": "2025-08-14", "card_made": "2026-11-05"}, f"ordered is made: {r}")
    r = read("My I-485 approved 11/02/2026, card produced 11/05/2026", kind="i485", posted=dt.date(2026, 11, 8))
    check(r.get("card_made") == "2026-11-05" and "card" not in r, f"an approval and the card made are a report: {r}")
    r = read("My I-485 approved 11/04/2026, card produced 11/03/2026", kind="i485", posted=dt.date(2026, 11, 8))
    check(r.get("i485_decided") == "2026-11-04" and r.get("card_made") == "2026-11-03",
          f"a card made the day before the approval message costs nothing: {r}")
    r = read("N-400 filed 1/5/2026\nN-400 RFE issued 3/2/2026\nN-400 RFE response sent 3/20/2026\nN-400 approved 3/30/2026", kind="mixed", posted=dt.date(2026, 4, 1))
    check(r.get("n400_rfe_issued") == "2026-03-02" and r.get("n400_rfe_answered") == "2026-03-20", f"an N-400 request and its answer: {r}")
    r = read("My I-140 filed 1/25/2026\nMy I-140 NOID issued 3/22/2026\nMy I-140 approved 3/30/2026", kind="mixed", posted=dt.date(2026, 4, 1))
    check(r.get("i140_noid_issued") == "2026-03-22" and "i140_rfe_issued" not in r, f"a notice of intent to deny is no evidence request: {r}")
    r = read("EAD card produced 11/05/2026, biometrics 09/10/2026", kind="i485", posted=dt.date(2026, 11, 6))
    check(r is None or "card" not in r, f"an EAD card isn't the green card: {r}")

    check(read("Still waiting for AP. For my daughter EAD approved on 9/3 and her AP approved on 9/4", kind="mixed",
               posted=dt.date(2024, 9, 20)) is None, "a child's case")
    r = read("I became current this month, my GC EAD approved today, my I 485 is still pending", kind="mixed",
             posted=dt.date(2024, 3, 29))
    check(r is None or "i485_decided" not in r, f"'GC EAD approved today' is the work permit, never the green card: {r}")
    r = read("RD - Feb 28, 2024 Biometrics - Apr 2, 2024 EAD+AP approved - June 14, 2024", kind="i485",
             posted=dt.date(2024, 7, 1))
    check(r == {"i485_receipt": "2024-02-28", "biometrics": "2024-04-02", "ead": "2024-06-14", "ap": "2024-06-14"},
          f"'EAD+AP': {r}")
    r = read("PWD submission 09-15-2021 PWD determination 03-15-2022 PERM submission 11-02-2022 PERM approved 11-01-2023",
             kind="mixed", posted=dt.date(2024, 11, 15))
    check(r == {"pwd_filed": "2021-09-15", "pwd_issued": "2022-03-15", "perm_filed": "2022-11-02",
                "perm_decided": "2023-11-01", "perm_decision": "approved"}, f"'submission': {r}")
    r = read("Hi all I140 Approved Priority Date: 01/12/2023 Receipt Date: 03/08/2024 Approval Date: 03/14/2024 Premium "
             "processing. I didn't file the i-485 concurrently", kind="mixed", posted=dt.date(2024, 3, 14))
    check(r == {"priority_date": "2023-01-12", "i140_receipt": "2024-03-08", "i140_decided": "2024-03-14",
                "i140_decision": "approved", "premium": "yes"}, f"the form a post opens with: {r}")

    r = read("My GC EAD (EB2) got approved yesterday Filed Nov-19-2024 Bio-Dec 16 Approved - Jan 15 PD is current Waiting "
             "for 131/485 Approvals", kind="mixed", posted=dt.date(2025, 1, 16))
    check(r is None or "i485_decided" not in r, f"a bare approval in a post naming the work permit isn't the I-485's: {r}")

    # Dates themselves.
    check(pd.parse_date("Mar 3, 2024", POSTED, "mdy") == ("2024-03-03", True), "a month name")
    check(pd.parse_date("3rd March 2024", POSTED, "mdy") == ("2024-03-03", True), "a day before the month name")
    check(pd.parse_date("2024-03-03", POSTED, "unknown") == ("2024-03-03", True), "ISO reads in any chat")
    check(pd.parse_date("13/14/2024", POSTED, "mdy") is None, "no 13th month either way")
    check(pd.parse_date("02/30/2024", POSTED, "mdy") is None, "no February 30th")
    check(pd.chat_order(["03/25/2023"] * 19 + ["25/03/2023"]) == "mdy", "a chat that writes month first")
    check(pd.chat_order(["03/25/2023"] * 5 + ["25/03/2023"] * 5) == "unknown", "a chat split both ways")
    check(pd.chat_order(["03/04/2023"] * 50) == "unknown", "a chat with no day over 12 says nothing")

    # The work permit and travel document by their form numbers (a Telegram timeline, Nov 21 2026): "I-765: Approval
    # document appeared on 11/17" is the work permit's approval and "I-131: Approval Notice on 11/21" the travel
    # document's. A bare RD in a chat about several forms still names no form, and a year typed as 27 stays unread.
    nov21 = dt.date(2026, 11, 21)
    r = read("Timeline: PD 03/13/2024 RD 12/18/2025 Bio: 01/16/2026 silence, and some silent updates still "
             "I485J Approval: 10/26/27 I485: Interview Scheduled to 12/2/27 I-765: Approval document appeared on 11/17, "
             "card was produced appeared on 11/19 I-131: Approval Notice on 11/21 so seem to be two standalone "
             "approvals not one common, but not quite sure", kind="mixed", posted=nov21)
    check(r == {"priority_date": "2024-03-13", "biometrics": "2026-01-16", "ead": "2026-11-17", "ap": "2026-11-21"},
          f"the I-765 and I-131 by number: {r}")
    r = read("My I-765 approved on 11/17 and I-131 approved 11/19", kind="mixed", posted=nov21)
    check(r == {"ead": "2026-11-17", "ap": "2026-11-19"}, f"the form numbers with a plain approved: {r}")
    r = read("My I-765 received 10/01/2026, still waiting", kind="mixed", posted=nov21)
    check(r is None or "ead" not in r, f"an I-765 receipt is never its approval: {r}")
    r = read("My I-485 approved on 11/17/2026!", kind="mixed", posted=nov21)
    check(r == {"i485_decided": "2026-11-17", "i485_decision": "approved"}, f"the I-485 still reads as before: {r}")

    # A timeline whose lines start with the date and no dash or colon after it (the readers audit, Dec 6 2026): the
    # step after each date is that date's, never the step on the line above it. Before, the second line's date took the
    # first line's "filed", and the filing and the approval were both lost.
    p6 = dt.date(2026, 6, 1)
    r = read("PERM approved Jan 5, 2025\nMar 2, 2025 I-140 filed\nApr 20, 2025 I-140 approved", "mixed", p6)
    check(r == {"perm_decided": "2025-01-05", "perm_decision": "approved", "i140_receipt": "2025-03-02",
                "i140_decided": "2025-04-20", "i140_decision": "approved"}, f"date-first lines with no separator: {r}")
    r = read("I-140 approved 02/01/2026\n03/03/2026 I-485 filed\n05/05/2026 I-485 approved", "mixed", p6)
    check(r == {"i140_decided": "2026-02-01", "i140_decision": "approved", "i485_receipt": "2026-03-03",
                "i485_decided": "2026-05-05", "i485_decision": "approved"}, f"and numeric dates: {r}")
    r = read("Timeline:\nMar 2, 2026 I-485 filed\nApr 10, 2026 I-485 approved", "mixed", p6)
    check(r == {"i485_receipt": "2026-03-02", "i485_decided": "2026-04-10", "i485_decision": "approved"},
          f"a timeline under a heading: {r}")
    # "RD" is a receipt date; PERM has none, so in a PERM post it's never the filing day.
    r = read("EB2 Perm ROW | PD 01/10/2025 | RD 03/12/2025 | Certified 10/02/2025", "perm", p6)
    check(r is None or r.get("perm_filed") != "2025-03-12", f"RD is never PERM's filing day: {r}")

    # An evidence request about the green card's own forms (the medical exam I-693, a waiver I-508, the I-864) is the
    # I-485's, never the I-140's (the readers audit, Dec 6 2026).
    r = read("Got an RFE for I-508 on my I-485. RFE responded 04/02/2026, waiting now", "mixed", p6)
    check(not r or not any(k.startswith("i140_rfe") for k in r), f"an I-485 evidence request is no I-140 step: {r}")
    r = read("I-140 RFE issued 02/03/2026, RFE responded 03/01/2026", "mixed", p6)
    check(r is not None and r.get("i140_rfe_answered") == "2026-03-01", f"an I-140's own still reads: {r}")

    # A waived interview is no interview: a Reddit timeline's "06/30 Emma said interview waived" was read as an interview
    # on Jun 30 (a spot check of 20 Reddit records, Dec 7 2026: 9 of 1,659 interview dates sat beside a waiver).
    p9 = dt.date(2026, 9, 29)
    timeline = ("My backend timeline:\n05/29 - Silent update\n06/30 Emma said interview waived\n"
                "09/21 Emma said my case was transferred to San Fernando FO")
    r = read(timeline, "mixed", p9)
    check(not r or "interview" not in r, f"a waived interview gives no interview date: {r}")
    r = read(timeline.replace("interview waived", "my interview has been waived"), "mixed", p9)
    check(not r or "interview" not in r, f"nor written another way: {r}")
    r = read(timeline.replace("Emma said interview waived", "Interview at the field office"), "mixed", p9)
    check(r is not None and r.get("interview") == "2026-06-30", f"a real interview still reads: {r}")

    # A move with its office between the word and the day (a Reddit timeline, Dec 17 2026, lost both).
    p17 = dt.date(2026, 12, 17)
    moved = ("I-485 RD: 06/29/2026\nBiometrics: 07/17/2026 (1st and 2nd FTA0)\nTransferred to non-local office (LNY): 10/06/2026\n"
             "3rd FTA0 + Silent Update: 12/15/2026\nCase approved: 12/16/2026")
    r = read(moved, "i485", p17)
    check(r is not None and r.get("transfer") == "2026-10-06" and r.get("i485_decided") == "2026-12-16", f"the move beside its office: {r}")
    r = read("I-485 filed 06/29/2026\nTransferred to San Fernando Valley field office - 09/21/2026", "i485", p17)
    check(r is not None and r.get("transfer") == "2026-09-21", f"a named office: {r}")
    r = read("I-485 filed 06/29/2026\nI485 transferred to Newark Field Office 10/07/26\nI765 transferred to Texas Service Center 8/03/26\n"
             "Biometrics 07/17/2026", "i485", p17)
    check(r is not None and r.get("transfer") == "2026-10-07" and r.get("biometrics") == "2026-07-17", f"another form's move is left out: {r}")
    r = read("I-485 filed 06/29/2026\nCase transferred to NBC: 08/01/2026\nTransferred to non local field office: 10/07/2026", "i485", p17)
    check(r is not None and r.get("transfer") == "2026-10-07", f"two moves keep the last: {r}")
    r = read("I-485 filed 06/29/2026. Transferred to NBC and biometrics 07/17/2026", "i485", p17)
    check(r is not None and r.get("biometrics") == "2026-07-17" and "transfer" not in r, f"the next step keeps its own day: {r}")

    # A family timeline posted to a WhatsApp group (the outside review, Dec 12 2026). A mention of another petition
    # ("given for a pending EB-2 I-485") labelled the case EB-2, and a line's own event ("BG check update") took the
    # approval written on the line above, so the real approval conflicted and the whole post was dropped.
    tampa = ("10/01/2025 I-485 submitted\nBiometrics waived (given for a pending EB-2 I-485)\n04/22/2026 Interview at Tampa FO\n"
             "04/23/2026 I-130 approved\n05/09/2026 BG check update\n12/02/2026 Silent update\n12/03/2026 I-485 approved")
    dec3 = dt.date(2026, 12, 3)
    # The I-130's own approval is read as the I-130's since Dec 14 2026 (family cases in scope), never the I-485's.
    tampa_read = {"i485_receipt": "2025-10-01", "interview": "2026-04-22", "i130_decided": "2026-04-23",
                  "i130_decision": "approved", "i485_decided": "2026-12-03", "i485_decision": "approved"}
    for kind in ("mixed", "i485"):
        r = read(tampa, kind, dec3)
        check(r == tampa_read, f"the Tampa timeline, its EB-2 another petition's ({kind}): {r}")
        r = read("PD 10/13/2022 I-130 submitted\n" + tampa, kind, dec3)
        check(r == {"priority_date": "2022-10-13", **tampa_read},
              f"with its priority date line, the BG check never the approval ({kind}): {r}")
    for line in ("Biometrics waived 10/20/2025", "Biometrics reused 10/20/2025", "Bio was waived on 10/20/2025",
                 "10/20/2025 Biometrics waived", "10/20/2025 - bio reused from my earlier case"):
        r = read(f"I-485 filed 10/01/2025\n{line}\nI-485 approved 12/03/2026", "i485", dec3)
        check(r is not None and "biometrics" not in r, f"a waived or reused biometrics is no appointment ({line!r}): {r}")
    r = read("04/23/2026 I-130 approved\n05/09/2026 BG check update\n12/03/2026 I-485 approved\n10/01/2025 I-485 filed",
             "i485", dec3)
    check(r == {"i130_decided": "2026-04-23", "i130_decision": "approved", "i485_decided": "2026-12-03",
                "i485_decision": "approved", "i485_receipt": "2025-10-01"},
          f"another form's approval is never the I-485's, even in an I-485 chat (the I-130's is its own): {r}")
    r = read("I-485 RD 10/01/2025, approved\n05/09/2026 background check done", "i485", dec3)
    check(r is None or "i485_decided" not in r, f"a label on the line above never labels a line's own event: {r}")
    r = read("I-485 RD:\n10/01/2025\nApproval date:\n12/03/2026", "i485", dec3)
    check(r == {"i485_receipt": "2025-10-01", "i485_decided": "2026-12-03", "i485_decision": "approved"},
          f"a label alone on the line above its date still labels it: {r}")
    r = read("12/02/2026 - silent update, I-485 approved soon I hope\n10/01/2025 - I-485 filed\n04/22/2026 - interview",
             "i485", dec3)
    check(r is None or "i485_decided" not in r, f"a date's own event comes first on its line: {r}")
    r = read("Biometrics 10/08/2026\n- I-765 approved 10/09/2026\nI-485 filed 09/11/2026", "i485", dec3)
    check(r is not None and r.get("biometrics") == "2026-10-08" and r.get("ead") == "2026-10-09",
          f"a dash starting the next line is never the date's separator: {r}")
    r = read("My EB-2 I-485 filed 10/01/2025, approved 12/03/2026", "i485", dec3)
    check(r is not None and r.get("category") == "EB-2", f"the case's own category still reads: {r}")
    r = read("EB-2 India (old PD from my previous EB-3) I-485 filed 10/01/2025, approved 12/03/2026", "i485", dec3)
    check(r is not None and r.get("category") == "EB-2", f"another petition's category is never this case's: {r}")

    # The interview notice ("Interview scheduled 10/29") is the day USCIS scheduled it, never the interview: the interview
    # is the day the post says it happened, or a scheduled day still ahead of the post.
    r = read("I-485 filed 12/30/25\nInterview scheduled 11/02/26\nDallas interview 12/07/26\nI-485 approved 12/12/26", "mixed",
             dt.date(2026, 12, 12))
    check(r == {"i485_receipt": "2025-12-30", "interview_scheduled": "2026-11-02", "interview": "2026-12-07", "i485_decided": "2026-12-12",
                "i485_decision": "approved"}, f"the notice day and the interview are two days: {r}")
    r = read("I-485 filed 12/30/25, interview scheduled 11/02/26, approved 12/12/26", "i485", dt.date(2026, 12, 12))
    check(r is not None and "interview" not in r and r.get("interview_scheduled") == "2026-11-02",
          f"a notice day alone is its own step, never the interview's day: {r}")
    r = read("I-485 filed 12/30/25, interview scheduled 11/02/25, approved 12/12/26", "i485", dt.date(2026, 12, 12))
    check(r is not None and "interview_scheduled" not in r and r["i485_decided"] == "2026-12-12",
          f"a notice before the filing is dropped alone, and the post still counts: {r}")
    r = read("I-485 RD 12/30/25. Interviewed 12/07/26, approved 12/12/26", "i485", dt.date(2026, 12, 12))
    check(r is not None and r.get("interview") == "2026-12-07", f"'Interviewed' is the interview: {r}")

    # A year written one behind in a timeline otherwise in order ("Interviewed 12/08/2025" after a 2026 filing): read
    # in order when that's the only reading that is, the slipped dates are fewer than the rest, and none lands after
    # the post. Otherwise the post reads as nothing, as before.
    dec10 = dt.date(2026, 12, 10)
    providence = ("I-130/I-485/I-765 filed 09/11/2026\nRequest for initial evidence 09/17/2026\nBiometrics 10/08/2026\n"
                  "I-765 approved 10/09/2026\nRFE response received 10/13/2026\nEAD card produced 10/15/2026\n"
                  "Interview scheduled 10/29/2026\nInterviewed 12/08/2025 at Providence FO\n"
                  "I-130 and I-485 approved 12/09/2025")
    r = read(providence, "mixed", dec10)
    # The I-130 filed and approved with the I-485 ("I-130/I-485/I-765 filed", "I-130 and I-485 approved"): its own
    # dates since Dec 14 2026.
    check(r == {"i485_receipt": "2026-09-11", "i130_receipt": "2026-09-11", "biometrics": "2026-10-08", "ead": "2026-10-09",
                "interview": "2026-12-08", "i485_decided": "2026-12-09", "i485_decision": "approved",
                "i130_decided": "2026-12-09", "i130_decision": "approved"}, f"the Providence timeline, its year slip: {r}")
    # The same timeline as it was posted: the package's receipt with no form beside it, a biometrics day scheduled and
    # one completed, the permit approved and its card printed. One step's two days had cancelled the whole post.
    posted = ("Applied: I-130, I-485, I-765.\nFO: Providence.\nTIME LINE:\n"
              "September 11th 2026: Forms received and receipt notice sent.\nSeptember 19th 2026: Biometrics scheduled.\n"
              "October 8th 2026: Biometrics completed.\nOctober 9th 2026: Form I-765 approved.\n"
              "October 13th 2026: RFE response received.\nOctober 15th 2026: EAD Card produced.\n"
              "October 29th 2026: Interview Scheduled.\nDecember 8th 2025: Interview attended.\n"
              "December 9th 2025: I-130 + I-485 approved.")
    for kind in ("mixed", "i485"):
        r = read(posted, kind, dec10)
        check(r == {"i485_receipt": "2026-09-11", "i130_receipt": "2026-09-11", "biometrics": "2026-10-08",
                    "ead": "2026-10-09", "interview": "2026-12-08", "i485_decided": "2026-12-09",
                    "i485_decision": "approved", "i130_decided": "2026-12-09", "i130_decision": "approved"},
              f"as it was posted, in a {kind} chat: {r}")
    packet = ("Married: 06/16/26\nPacket filed: 07/13/26\nNOA1: 07/16/26\nBiometrics scheduled: 07/17/26\n"
              "Biometrics appointment (Originally): 08/04/26\nBiometrics appointment (Rescheduled): 07/28/26\n"
              "Interview scheduled: 08/05/26\nInterview appointment: 09/14/26\nI-485 approved: 09/15/26")
    r = read(packet, "mixed", dec10)
    check(r == {"i485_receipt": "2026-07-13", "biometrics": "2026-07-28", "interview": "2026-09-14",
                "interview_scheduled": "2026-08-05",
                "i485_decided": "2026-09-15", "i485_decision": "approved"}, f"a day moved is the day it was moved to: {r}")
    r = read("I-485 and I-765 packets filed (AOS & EAD): 01/04/2026\nNOA1: 01/08/2026\nBiometrics: 02/02/2026", "mixed", dec10)
    check(r is not None and "ead" not in r, f"a permit's filing is never its approval: {r}")
    r = read("I-140 and PERM forms received 03/02/2026, biometrics 04/02/2026", "mixed", dec10)
    check(r is None or "i485_receipt" not in r, f"another package's receipt is never the I-485's: {r}")
    check(read("I-485 filed 09/11/2026, I-485 approved 12/09/2025", "mixed", dec10) is None,
          "one date against one: which is the slip can't be told")
    check(read(providence, "mixed", dt.date(2026, 12, 7)) is None, "a slip put right can't land after the post")
    r = read(providence, "i485", dec10)
    check(r is not None and r.get("i485_receipt") == "2026-09-11" and not any(k.startswith("i140") for k in r),
          f"'RFE response received' is the evidence answered, never a receipt nor an I-140 step in a post without one: {r}")
    r = read("I-140 RFE issued 02/03/2026, RFE response received 03/01/2026", "mixed", p6)
    check(r is not None and r.get("i140_rfe_answered") == "2026-03-01", f"an I-140's own RFE answer still reads: {r}")
    r = read("I-140 approved 01/05/2026. I-485 filed 02/01/2026, I-485 RFE response received 05/01/2026", "mixed", p6)
    check(r is not None and "i140_rfe_answered" not in r and r.get("i140_decided") == "2026-01-05",
          f"an RFE answer the I-485 is named beside is never the I-140's: {r}")
    r = read("I-140 approved 01/05/2026\nI-485 filed 02/01/2026\n05/01/2026 RFE response received", "mixed", p6)
    check(r is not None and "i140_rfe_answered" not in r, f"nor in a post naming both, with no form beside it: {r}")
    check(read("I-485 approved 12/09/2025\nI-485 filed 09/11/2026\nBiometrics 10/08/2026\nEAD 10/09/2026", "mixed", dec10) is None,
          "a timeline not written in order is never put in order")

    # The EB-3 timeline from the same review: two moves (the format holds the first), silent updates and history codes
    # that are events of their own, and the case's own category.
    eb3 = ("EB-3 India\nPD 08/08/2012\nI-485 filed 12/30/25\nBiometrics 01/13/26\nSan Diego FO transfer 03/03/26\n"
           "San Jose FO transfer and FTA1s 03/31/26\nEAD 04/10/26\nInterview scheduled 11/02/26\nDallas interview 12/07/26\n"
           "Silent updates 12/08/26 and 12/10/26\nTwo H008 12/11/26\nI-485 approved 12/12/26")
    r = read(eb3, "mixed", dt.date(2026, 12, 12))
    check(r == {"category": "EB-3", "priority_date": "2012-08-08", "i485_receipt": "2025-12-30", "biometrics": "2026-01-13",
                "transfer": "2026-03-03", "ead": "2026-04-10", "interview_scheduled": "2026-11-02", "interview": "2026-12-07", "i485_decided": "2026-12-12",
                "i485_decision": "approved"}, f"the EB-3 India timeline: {r}")

    # Which kind of case a post is about, from its own words: another petition never counts.
    check(pd.without_other_cases("Biometrics waived (given for a pending EB-2 I-485)").count("EB-2") == 0,
          "a pending petition named in passing is another case")
    check("U.S. citizen" in pd.without_other_cases("Married to a U.S. citizen, my previous EB-3 was withdrawn"),
          "what isn't another case's stays as written")
    check(pd.post_basis(tampa, None) == ("Family", False), "the Tampa timeline is a family case")
    check(pd.post_basis(tampa, "EB-2") == ("Family", False), "a category read from another petition's mention is dropped")
    check(pd.post_basis("Through PERM. After our marriage my wife joined as a derivative. I-485 RD 10/14/2025", None)
          == (None, False), "an employment case whose spouse joined it stays employment")
    check(pd.post_basis("Marriage based AOS. I-485 RD 10/14/2025", None) == ("Family", False), "a marriage case")
    check(pd.post_basis("I-130 approved 04/23/2026, EB-2 I-485 approved 12/03/2026", "EB-2") == (None, True),
          "a family petition and an employment one, both its own: unclear")
    check(pd.post_basis("I-130 approved 04/23/2026, I-485 approved 12/03/2026", "EB-2") == (None, True),
          "a family petition, and a category from outside its words (a screenshot): unclear")
    check(pd.post_basis("I-485 approved today, thanks all", "EB-3") == ("EB-3", False),
          "a category from the person's earlier words stays")
    check(pd.post_basis(eb3, "EB-3") == ("EB-3", False), "the EB-3 timeline")

    # Dec 14 2026: family petitions, the consulate and the H-1B are read, each into its own fields.
    sep10 = dt.date(2026, 9, 10)
    r = read("I-130 filed 01/15/2025\nI-130 approved 09/02/2026", "mixed", sep10)
    check(r == {"i130_receipt": "2025-01-15", "i130_decided": "2026-09-02", "i130_decision": "approved"},
          f"an I-130 filed and approved: {r}")
    jun20 = dt.date(2026, 6, 20)
    consular = "DQ 03/10/2026\nInterview 06/15/2026\nVisa issued 06/18/2026"
    want = {"nvc_complete": "2026-03-10", "consular_interview": "2026-06-15", "visa_issued": "2026-06-18",
            "consular_outcome": "issued"}
    r = read(consular, "consular", jun20)
    check(r == want, f"a consulate chat's interview is the consulate's: {r}")
    r = read(consular, "mixed", jun20)
    check(r == want, f"so is one beside the NVC and a visa in any chat, never an I-485 interview: {r}")
    r = read("I-485 filed 01/10/2026\nInterview 06/15/2026\nVisa issued 06/18/2026", "mixed", jun20)
    check(r is not None and r.get("interview") == "2026-06-15" and "consular_interview" not in r,
          f"beside an I-485 the interview stays the I-485's: {r}")
    r = read("DQ 03/10/2026, interview scheduled at the embassy for 08/20/2026", "consular", jun20)
    check(not r or "visa_issued" not in r, f"a scheduled interview is no visa: {r}")
    # Dec 24 2026: what follows the interview, each day as the post states it.
    aug30 = dt.date(2026, 8, 30)
    held = ("NVC DQ 03/10/2026\nInterview 06/15/2026\n221(g) issued 06/15/2026\n221g documents submitted 06/20/2026\n"
            "Visa issued 08/03/2026\nPassport received with visa 08/10/2026\nEntered the US 08/25/2026")
    steps = {"consular_admin_processing": "2026-06-15", "consular_documents_sent": "2026-06-20",
             "passport_returned": "2026-08-10", "us_entry": "2026-08-25"}
    r = read(held, "mixed", aug30)
    check(pd.AFTER_INTERVIEW_OPEN is True and r == {**want, "visa_issued": "2026-08-03", **steps}, f"a hold and what followed it: {r}")
    pd.AFTER_INTERVIEW_OPEN = False
    r = read(held, "mixed", aug30)
    check(r == {**want, "visa_issued": "2026-08-03"}, f"switched off, none of the four is kept and the rest reads the same: {r}")
    pd.AFTER_INTERVIEW_OPEN = True
    r = read("IR1 case. 06/15/2026 - Interview at the embassy\n06/15/2026 - 221(g)\n08/03/2026 - Visa issued", "consular", aug30)
    check(r is not None and r.get("consular_admin_processing") == "2026-06-15" and r.get("visa_issued") == "2026-08-03",
          f"the same, written date first: {r}")
    for text, why in ((held.replace("NVC DQ 03/10/2026", "H-1B stamping"), "a work visa's stamping"),
                      (held + "\nI-485 filed 01/10/2026", "an adjustment case"),
                      (held.replace("NVC DQ 03/10/2026\n", ""), "nothing says it's an immigrant case")):
        r = read(text, "mixed", aug30)
        check(not r or not set(steps) & set(r), f"none of the four from {why}: {r}")
    r = read("DQ 03/10/2026\nInterview 06/15/2026\n221(g) 06/15/2026\nPassport returned 06/16/2026\nEntered US 05/01/2019", "mixed", aug30)
    check(r is not None and r.get("consular_admin_processing") == "2026-06-15" and "passport_returned" not in r and "us_entry" not in r,
          f"a passport back or an entry with no visa day is neither: {r}")
    r = read("NVC documents submitted 01/05/2026\nDQ 03/10/2026\nInterview 06/15/2026\n221g cleared 07/20/2026", "mixed", aug30)
    check(r == {"nvc_complete": "2026-03-10", "consular_interview": "2026-06-15"}, f"NVC's papers, and a hold's end, are no step: {r}")
    r = read("DQ 03/10/2026\nInterview 06/15/2026\n221(g) 05/15/2026", "mixed", aug30)
    check(r == {"nvc_complete": "2026-03-10", "consular_interview": "2026-06-15"}, f"a hold before its interview was misread: {r}")
    r = read("NVC DQ 03/10/2026. Interview 06/15/2026, got a 221(g) and I'm still waiting", "mixed", aug30)
    check(r is not None and "consular_admin_processing" not in r, f"a hold with no day of its own gets none: {r}")
    apr20 = dt.date(2026, 4, 20)
    r = read("H1B filed 04/01/2026 with premium processing\nH1B approved 04/14/2026", "mixed", apr20)
    check(r == {"h1b_filed": "2026-04-01", "h1b_decided": "2026-04-14", "h1b_decision": "approved", "h1b_premium": "yes"},
          f"an H-1B with premium: {r}")
    aug25 = dt.date(2026, 8, 25)
    r = read("H-1B filed 04/01/2026 under regular processing\nH-1B approved 08/20/2026", "mixed", aug25)
    check(r is not None and r.get("h1b_premium") == "none", f"an H-1B said to be regular: {r}")
    r = read("H1B transfer filed 04/01/2026, approved within 15 business days: H1B approved 04/16/2026", "mixed", apr20)
    check(r is not None and r.get("h1b_premium") == "yes", f"premium's 15-business-day clock named: {r}")
    sep1 = dt.date(2026, 9, 1)
    r = read("02/13/2026: I-485 and I-130 filed concurrently\n03/07/2026: biometrics\n08/04/2026: Interview at the FO",
             "mixed", sep1)
    check(r is not None and r.get("i485_receipt") == r.get("i130_receipt") == "2026-02-13",
          f"a package filed together: both forms' receipt: {r}")
    r = read("Concurrent I-130, I-131, I-485 - Oct 25th, 2024 Interview after bio - Feb 11th 2026 I-130 Approved - "
             "Feb 12th 2026", "mixed", dt.date(2026, 5, 12))
    check(r is None or ("i485_decided" not in r and "biometrics" not in r),
          f"an I-130's approval never makes a half-read post a parser record, nor the I-485's approval: {r}")
    r = read("I-130 filed: March 21, 2026 I-485/765 filed concurrently: April 23, 2026 Biometrics scheduled: May 16, "
             "completed June 03, 2026 Seattle FO", "mixed", dt.date(2026, 8, 1))
    check(r is None, f"so the model reads it whole, as before: {r}")
    r = read("I-140 filed 02/01/2026 with premium, I-140 approved 02/20/2026. H1B extension filed 01/05/2026, "
             "H1B approved 04/10/2026", "mixed", apr20)
    check(r is not None and r.get("premium") == "yes" and "h1b_premium" not in r,
          f"the I-140's premium is never the H-1B's: {r}")

    # A timeline giving the I-485's filing and its receipt a few days apart (a Telegram post, Dec 17 2026): one filing,
    # never two values for one step. The receipt's day is kept, since the figures time from USCIS's received date.
    # "Case approved" beside "Green Card being processed" is the I-485's approval: the green card is the I-485's form.
    dec17 = dt.date(2026, 12, 17)
    cleaned = ("from top to Bottom for better reading:\nHere's your I-485 timeline, cleaned up:\n"
               "March 18, 2026 — Application filed and submitted to USCIS.\n"
               "March 20, 2026 — Receipt letter emailed; USCIS officially accepted the case.\n"
               "April 23, 2026 — Background database checks received (FBI, biometrics, name checks).\n"
               "November 6, 2026 — Interview scheduled; interview notice ordered.\n"
               "December 15, 2026 — Interview day in Cincinnati.\n"
               "December 16, 2026 — Case approved. Green Card being processed.")
    r = read(cleaned, "i485", dec17)
    # The background checks line names biometrics among the checks, never an appointment day.
    check(r == {"i485_receipt": "2026-03-20", "interview_scheduled": "2026-11-06", "interview": "2026-12-15", "i485_decided": "2026-12-16",
                "i485_decision": "approved"}, f"a filing and its receipt two days apart are one filing: {r}")
    check(read(cleaned.replace("March 20, 2026", "April 27, 2026"), "i485", dec17) is None,
          "a filing and a receipt 40 days apart still contradict")
    r = read("I-485 RD 03/20/2026\nI-485 filed 03/18/2026\nI-485 approved 12/16/2026", "i485", dec17)
    check(r is not None and r.get("i485_receipt") == "2026-03-20", f"the receipt's day wins written first too: {r}")
    r = read("I-485 filed 03/18/2026\nI-485 submitted 03/20/2026\nI-485 approved 12/16/2026", "i485", dec17)
    check(r is not None and r.get("i485_receipt") == "2026-03-18", f"with no receipt named, the earlier day: {r}")
    r = read("I-485 approved 11/03/2026. Green card arrived, received 11/20/2026", "i485", dt.date(2026, 11, 21))
    check(r == {"i485_decided": "2026-11-03", "i485_decision": "approved"},
          f"the green card received is its arriving, never the I-485's receipt: {r}")

    # The Supplement J (I-485J) is the job offer's own filing, with its own receipt and approval: never the green card's.
    oct20 = dt.date(2026, 10, 20)
    for said in ("My 485J was approved 10/01/2026", "I-485J approved on 10/01/2026", "485 J approved 10/01/2026",
                 "I485 Supplement J approved 10/01/2026", "Supp J approval: 10/01/2026", "I-485 Supp. J - approved - 10/01/2026",
                 "Form I-485(J) approved 10/01/2026", "Sup J approved 10/01/2026, still waiting",
                 "10/01/2026: 485J approved", "I-485J received 10/01/2026"):
        for kind in ("i485", "mixed"):
            r = read(said, kind, oct20) or {}
            check("i485_decided" not in r and "i485_receipt" not in r, f"a Supplement J's step is never the I-485's ({kind}): {said!r} {r}")
    r = read("I-485 filed 02/03/2026\n485J filed 08/12/2026\n485J approved 10/01/2026\nEAD approved 04/30/2026", "i485", oct20)
    check(r == {"i485_receipt": "2026-02-03", "ead": "2026-04-30", "i485j_filed": "2026-08-12", "i485j_approved": "2026-10-01"},
          f"the rest of a post naming a Supplement J is read, and its own two days: {r}")
    r = read("I-485 filed 02/03/2026\n485J approved 09/01/2026\nI-485 approved 10/15/2026", "i485", oct20)
    check(r == {"i485_receipt": "2026-02-03", "i485j_approved": "2026-09-01", "i485_decided": "2026-10-15", "i485_decision": "approved"},
          f"and the I-485's own approval beside it: {r}")
    check((read("485J approved today!", "i485", oct20) or {}).get("i485_decided") is None, "nor when it was approved today")

    # The papers beside a green card case (Dec 22 2026): a student's OPT and STEM OPT work permits, an I-539 that isn't
    # an H-4's, the I-485's Supplement J, and DOL's request for information on a PERM.
    r = read("OPT filed 02/03/2026\nOPT approved 04/10/2026\nOPT card received 04/18/2026", "mixed", oct20)
    check(r == {"opt_filed": "2026-02-03", "opt_approved": "2026-04-10", "opt_card": "2026-04-18"}, f"an OPT work permit: {r}")
    r = read("STEM OPT EAD applied 02/03/2026, STEM OPT EAD approved 04/10/2026 with premium processing", "mixed", oct20)
    check(r == {"stem_filed": "2026-02-03", "stem_approved": "2026-04-10", "stem_premium": "yes"},
          f"a STEM OPT extension is its own, never OPT's nor the green card case's permit: {r}")
    r = read("STEM OPT extension filed 02/03/2026 without premium, STEM OPT extension approved 07/10/2026", "mixed", oct20)
    check(r is not None and r.get("stem_premium") == "none", f"regular said in words: {r}")
    r = read("I-485 filed 02/03/2026, biometrics 03/01/2026, OPT EAD approved 04/10/2026", "i485", oct20)
    check(r is not None and "ead" not in r, f"an OPT permit is never the I-485's work permit: {r}")
    r = read("I-485 filed 02/03/2026, EAD approved 04/30/2026, OPT expires 08/01/2026", "i485", oct20)
    check(r == {"i485_receipt": "2026-02-03", "ead": "2026-04-30"}, f"the day an OPT ends is no step: {r}")
    r = read("I-539 COS B-2 to F-1 filed 03/02/2026, I-539 approved 06/20/2026", "mixed", oct20)
    check(r == {"i539_filed": "2026-03-02", "i539_approved": "2026-06-20", "i539_kind": "student"}, f"a change to F-1: {r}")
    r = read("B2 visitor extension. I-539 filed 03/02/2026. I-539 approved 06/20/2026", "mixed", oct20)
    check(r is not None and r.get("i539_kind") == "visitor", f"a visitor's extension: {r}")
    r = read("L-2 extension: I-539 filed 03/02/2026, I-539 approved 06/20/2026", "mixed", oct20)
    check(r is not None and r.get("i539_kind") == "l2", f"an L-2 spouse's: {r}")
    r = read("H-4 extension: I-539 filed 03/02/2026, I-539 approved 06/20/2026", "mixed", oct20)
    check(r == {"h4_filed": "2026-03-02", "h4_approved": "2026-06-20"}, f"an H-4's I-539 is the H-4 extension's own: {r}")
    r = read("I-539 filed 03/02/2026, I-539 approved 06/20/2026", "mixed", oct20)
    check(r is not None and "i539_kind" not in r, f"one that doesn't say which kind says so: {r}")
    r = read("I-485 filed 02/03/2026\n485J filed 08/01/2026\n485J approved 09/01/2026", "i485", oct20)
    check(r is not None and r.get("i485j_filed") == "2026-08-01" and r.get("i485j_approved") == "2026-09-01"
          and "i485_decided" not in r, f"a Supplement J's own two days: {r}")
    for line in ("I-485 and I-485J filed 02/03/2026", "I-485/I-765/I-485J filed: 02/03/2026", "02/03/2026 - I-485, I-765, I-485J filed",
                 "**02/03/2026** I-485 + 485J received"):
        r = read(f"{line}\nBiometrics 03/01/2026\nI-485/I-485J approval - 09/01/2026", "mixed", oct20)
        check(r == {"i485_receipt": "2026-02-03", "i485j_filed": "2026-02-03", "biometrics": "2026-03-01", "i485_decided": "2026-09-01",
                    "i485_decision": "approved", "i485j_approved": "2026-09-01"}, f"filed and approved together, the day is both ({line!r}): {r}")
    r = read("Filed 10/01/2025, RFI received 08/03/2026, RFI response submitted 08/20/2026", "perm", oct20)
    check(r == {"perm_filed": "2025-10-01", "perm_rfi": "2026-08-03", "perm_rfi_answered": "2026-08-20"}, f"a PERM's RFI: {r}")
    r = read("PD 10/01/2025. RFI issued 08/03/2026. PERM approved 10/10/2026", "perm", oct20)
    check(r is not None and r.get("perm_rfi") == "2026-08-03" and r.get("perm_decided") == "2026-10-10", f"and its decision: {r}")
    check(read("Filed 10/01/2025, RFI issued 08/03/2025", "perm", oct20) is None, "an RFI before the filing was misread")
    r = read("I-485 filed 02/03/2026, EAD approved 04/30/2026, OPT filed 03/01/2027", "i485", oct20)
    check(r == {"i485_receipt": "2026-02-03", "ead": "2026-04-30"}, f"a paper's day that can't be right costs that paper alone: {r}")
    check(read("My OPT filed 04/10/2026, OPT approved 02/03/2026", "mixed", oct20) is None, "nor an approval before its filing")

    # Biometrics and interviews that weren't the usual appointment are said, never a day (the merge's STEP_NOTES).
    for line, said in (("Biometrics reused from my earlier case", {"biometrics_how": "reused"}),
                       ("06/30 USCIS waived my biometrics", {"biometrics_how": "waived"}),
                       ("Biometrics waived (given for a pending EB-2 I-485)", {"biometrics_how": "waived"}),
                       ("I-485 filed 02/03/2026, interview waived, card in hand", {"interview_how": "waived"}),
                       # Who an interview was for isn't kept: the Privacy Policy names only held, waived or reused.
                       ("07/14 family interview at the Tampa office", {}),
                       ("We were interviewed together on 07/14", {}),
                       ("Hoping my interview gets waived", {}), ("Biometrics was not waived", {}),
                       ("Is the interview waived for EB-2?", {}), ("My friend's interview was waived", {}),
                       ("Biometrics done 03/02, interview 07/14", {}),
                       ("Biometrics waived.\nThen my biometrics were reused", {})):
        check(pd.step_notes(line) == said, f"{line!r} read as {pd.step_notes(line)}")

    # The forms beside a green card case (Dec 29 2026): whose step a bare date is comes from the form named nearest it.
    later = dt.date(2026, 12, 20)
    r = read("My N-400 timeline\nApplied: 03/02/2026\nBiometrics: 04/01/2026\nInterview: 06/15/2026\nOath ceremony: 07/20/2026",
             "mixed", later)
    check(r == {"n400_filed": "2026-03-02", "n400_biometrics": "2026-04-01", "n400_interview": "2026-06-15",
                "n400_oath": "2026-07-20"}, f"an N-400's bare steps are its own, never the I-485's: {r}")
    r = read("May 2020: applied for green card\nSept 2025: N-400 submitted\nApril 2026: interview", "mixed", later)
    check(r == {"n400_filed": "2025-09", "n400_interview": "2026-04"}, f"the old green card days are never the N-400's: {r}")
    r = read("I-751\n02/02/2025 filed\n03/10/2025 biometrics\n05/05/2026 approved\nN-400\n06/01/2026 filed", "mixed", later)
    check(r == {"i751_filed": "2025-02-02", "i751_biometrics": "2025-03-10", "i751_approved": "2026-05-05",
                "n400_filed": "2026-06-01"}, f"two forms, each its own heading: {r}")
    r = read("N-400 filed 03/02/2026, oath ceremony notice mailed 07/01/2026, biometrics 04/01/2026", "mixed", later)
    check(r is not None and "n400_oath" not in r, f"the day an oath notice was sent is no oath: {r}")
    r = read("K-1 timeline: I-129F filed 01/10/2026, NOA2 approved 06/03/2026", "mixed", later)
    check(r == {"i129f_filed": "2026-01-10", "i129f_approved": "2026-06-03"}, f"a fiance petition: {r}")
    r = pd.read_post("I-129F NOA1: 10 January 2026\nRFE: 14 April 2026\nNOA2: 3 June 2026", dt.date(2026, 7, 1), "mixed", "mdy", partial=True)
    check((r or {}).get("i129f_rfe") == "2026-04-14", f"its evidence request: {r}")
    r = pd.read_post("I-129F NOA1: 10 January 2026\nNOA2: 3 June 2026\nRFE: 14 May 2026", dt.date(2026, 7, 1), "mixed", "mdy", partial=True)
    check("i129f_rfe" not in (r or {}) or r["i129f_rfe"] < r.get("i129f_approved", "9"), f"a request never follows the approval: {r}")
    r = pd.read_post("I-129F NOA1: 15 November 2024, rfe in July then rfe received on 7.30.25", dt.date(2025, 10, 1), "mixed", "mdy", partial=True)
    check("i129f_rfe" not in (r or {}), f"a request named twice gives no day: {r}")
    r = read("My O-1 petition filed 03/01/2026 with premium, approved 03/12/2026", "mixed", later)
    check(r == {"o1_filed": "2026-03-01", "o1_approved": "2026-03-12", "o1_premium": "yes"}, f"an O-1: {r}")
    r = read("OPT applied: 02/03/2026, approved: 04/01/2026, card received 04/10/2026", "mixed", later)
    check(r == {"opt_filed": "2026-02-03", "opt_approved": "2026-04-01", "opt_card": "2026-04-10"}, f"a student's OPT: {r}")
    r = read("On STEM OPT, I-485 filed 03/01/2026, biometrics 04/01/2026", "i485", later)
    check(r == {"i485_receipt": "2026-03-01", "biometrics": "2026-04-01"}, f"a status named in passing claims nothing: {r}")
    r = read("H4 EAD filed 03/01/2026 standalone, H4 EAD approved 08/01/2026", "mixed", later)
    check(r == {"h4_ead_filed": "2026-03-01", "h4_ead_approved": "2026-08-01", "h4_ead_route": "alone"}, f"an H-4 permit: {r}")
    r = read("I-539 filed 03/01/2026, approved 08/01/2026", "mixed", later)
    check(r == {"i539_filed": "2026-03-01", "i539_approved": "2026-08-01"}, f"an I-539's bare approval: {r}")
    r = read("I can apply N-400 from 03/01/2026 and I will file 05/01/2026", "mixed", later)
    check(r is None, f"a day still to come is no filing: {r}")

    # A single step is read only when asked for, and only the poster's own.
    lone = lambda text: pd.read_post(text, later, "mixed", "mdy", partial=True)  # noqa: E731
    check(read("I filed N-400 on 3/2/2026, waiting.", "mixed", later) is None, "one step alone is no case")
    check(lone("I filed N-400 on 3/2/2026, waiting.") == {"n400_filed": "2026-03-02"}, "asked for, it's a partial")
    history = ("We received your Form N-400, Application for Naturalization, and sent you a receipt notice.\n"
               "April 27, 2026\nApril 9, 2026\nDecember 30, 2025\nI am waiting")
    check("n400_filed" not in (lone(history) or {}), "a history's newest day beside older ones is no filing day")
    above = "My OPT timeline\nFeb 25, 2026\nApplication filed\nFeb 28, 2026\nBiometrics appointment notice"
    check((lone(above) or {}).get("opt_filed") != "2026-02-28", "a date written over its step isn't the step above's")
    check("i751_biometrics" not in (lone("I filed my I-751. Biometrics Appointment Notice: March 1, 2026") or {}),
          "a letter's day is no appointment")
    check("opt_approved" not in (lone("I applied for OPT. Pending approval on May 4, 2026") or {}), "pending isn't approved")
    day = dt.date(2026, 12, 20)
    dq = lambda text: (pd.read_post(text, day, "consular", "mdy", partial=True) or {}).get("nvc_complete")  # noqa: E731
    check(dq("F2A DQ January 2025") == "2025-01", "a consulate chat's shorthand is the writer's own")
    check(dq("With my DQ since March 2026") == "2026-03", "a DQ said as the day it has stood from")
    check(dq("DQ January 2025, has anyone had the letter?") is None, "a question after others is nobody's date")
    check(dq("Interviews are up to DQ January 2025") is None, "a queue's cutoff is nobody's own date")
    check(dq("My DQ date is May 15") is None, "a DQ day with no year is never given one")
    chart = "I filed my I-751 on 10/02/2026.\n(Approval or Denial)\n10/02/2026"
    check("i751_denied" not in (lone(chart) or {}), "a stage that names both outcomes is neither")
    mine = lambda text: pd.own_form(text, dt.date(2026, 6, 1), "mdy")  # noqa: E731
    hist = "I-90 renewal\nReceipt # July 25, 2026 We have approved your Form I-90, Application to Replace Card"
    check("form_filed" not in (mine(hist) or {}), "a day before 'We have approved' is never the filing")
    newest = "I filed my I-90. We scheduled you for a biometrics appointment receipt notice. August 5, 2026\nJune 7, 2026\nMay 3, 2025"
    check((mine(newest) or {}).get("form_filed") != "2026-08-05", "a history's newest day is never the filing")
    check(mine("My I-601A was filed on 5/30/2023; this is for the I-601, not the I-601A.") is None, "another waiver's post is not read")
    both = dt.date(2026, 6, 1)
    full = lambda text: pd.read_post(text, both, "mixed", "mdy", partial=True) or {}  # noqa: E731
    got = full("I filed my I-485 on 1/5/2026. RFE received on 3/2/2026, RFE response sent 3/20/2026.")
    check((got.get("i485_rfe_issued"), got.get("i485_rfe_answered"), got.get("i140_rfe_issued")) == ("2026-03-02", "2026-03-20", None),
          f"an evidence request is the one form's the post names: {got}")
    got = full("My I-140 and I-485 are pending. RFE received on 3/2/2026.")
    check(not any("rfe_issued" in k for k in got), f"two forms and no word which: {got}")
    got = full("I filed my N-400 on 1/5/2026. RFE received on 3/2/2026.")
    check(not any("rfe_issued" in k for k in got), f"a form with no place for it: {got}")
    got = full("PERM filed 1/5/2025, audit received 9/2/2025, audit response sent 9/20/2025.")
    check((got.get("perm_audit"), got.get("perm_audit_answered")) == ("2025-09-02", "2025-09-20"), f"the audit and its answer: {got}")
    got = full("I-130 approved, NVC welcome letter 2/3/2026, fees paid 2/10/2026, DS-260 submitted 3/1/2026.")
    check((got.get("nvc_case"), got.get("nvc_fees_paid"), got.get("ds260_submitted")) == ("2026-02-03", "2026-02-10", "2026-03-01"),
          f"the visa center's days: {got}")
    check((mine("I filed my I-90 on 1/5/2026 and got an RFE on 3/2/2026.") or {}).get("form_rfe") == "2026-03-02",
          "a shared form's evidence request")
    got = full("I filed my I-485 and got an RFE. 5/11/2026 update: still waiting.")
    check("i485_rfe_issued" not in got, f"the next sentence's day is not the request's: {got}")
    got = full("I-485 pending. The RFE was on the I-485J, RFE received 3/14/2026.")
    check("i485_rfe_issued" not in got, f"a Supplement J request is not the I-485's: {got}")
    got = full("My I-140 was approved without RFE on 2/5/2026, I filed it 1/5/2026.")
    check(not any("rfe" in k for k in got), f"no request: {got}")
    got = full("I-485 filed 1/5/2026, medical RFE answered 3/20/2026.")
    check(got.get("i485_rfe_answered") == "2026-03-20", f"a medical's request is the I-485's: {got}")
    got = full("I filed my I-485 on 1/5/2026. 3/2/2026: RFE issued for I-130 and I-485.")
    check(not any("rfe" in k for k in got), f"a request on two forms is nobody's: {got}")
    got = full("I filed my I-485 on 1/5/2026. I have responded to medical RFE on 5/29/2026.")
    check((got.get("i485_rfe_answered"), got.get("i485_rfe_issued")) == ("2026-05-29", None), f"a response is never the request: {got}")
    got = full("I-485 filed 1/5/2026, approved 3/2/2026. Card was produced on 3/9/2026.")
    check((got.get("card_made"), got.get("card")) == ("2026-03-09", None), f"a produced day is the card made: {got}")
    check("card" not in full("I-485 and EAD filed 1/5/2026. Card was produced on 3/9/2026."), "a work permit's card is not the green card")
    check(full("My PWD was filed on 11/15/2023.").get("pwd_filed") == "2023-11-15", "a wage request was filed")
    other = json.loads((Path(__file__).parent / "data" / "other_forms.json").read_text())
    known = {(f["id"], None) for f in other["forms"]} | {(form, c["id"]) for form, list_ in other["classes"].items() for c in list_}
    check(set(pd._OWN_WORDS) <= known, "every form and class read is one that can be shared")
    check(mine("I-90 timeline\nFiled 1/5/2026\nApproved 4/2/2026") ==
          {"form_code": "i90", "form_filed": "2026-01-05", "form_approved": "2026-04-02"}, "an I-90's days are its own")
    check(mine("My L-1B petition was filed 1/5/2026 and approved 2/2/2026") ==
          {"form_code": "i129", "form_class": "l1b", "form_filed": "2026-01-05", "form_approved": "2026-02-02"}, "an I-129 by class")
    check(mine("I filed my I-485 and I-131 on 1/5/2026, approved 2/2/2026") is None, "beside a green card case, not its own form")
    check(mine("I-131 re-entry permit filed 1/5/2026, approved 2/2/2026") ==
          {"form_code": "i131", "form_filed": "2026-01-05", "form_approved": "2026-02-02"}, "a re-entry permit's own days")
    check(mine("I-131 filed 1/5/2026, approved 2/2/2026") is None, "an I-131 that says no permit may be advance parole")
    check(mine("My L-1B petition filed 1/5/2026, biometrics 2/2/2026") is None, "a petition takes no fingerprints")
    check(mine("My N-600 and I-90, filed 1/5/2026") is None, "two forms, neither is told apart")
    for told in ("My wife filed her I-751 on 3/2/2026.", "My husband's I-485 was filed 3/2/2026",
                 "N-400 filed 3/2/2026", "I filed N-400 on 3/2/2024 and my friend says it's slow"):
        check(lone(told) is None, f"never a relative's, nobody's or hearsay: {told}")
    check(dq("my search on the status tool shows processing DQ of March 2026") is None, "the tool's processing month is no DQ")

    # A day written year first with dots, and a month on its own.
    r = read("I-485 RD 2023.01.04, approved 2023.09.12", kind="i485")
    check(r == {"i485_receipt": "2023-01-04", "i485_decided": "2023-09-12", "i485_decision": "approved"}, f"dots: {r}")
    r = read("My PD 2022.05, I-140 approved 2023/09/12", kind="i485")
    check(r == {"priority_date": "2022-05", "i140_decided": "2023-09-12", "i140_decision": "approved"}, f"a month: {r}")

    # A day with no year that could be a past day of this timeline is never put in the year to come.
    r = read("My I-485 RD 01/02/2023. Biometrics 01/14", kind="i485", posted=dt.date(2023, 12, 29))
    check(r is None or "biometrics" not in r, f"ambiguous appointment left out: {r}")
    r = read("My I-485 filed 11/02/2023. Biometrics on 01/14", kind="i485", posted=dt.date(2023, 12, 29))
    check(r == {"i485_receipt": "2023-11-02", "biometrics": "2024-01-14"}, f"an appointment still ahead stays: {r}")

    # A history read off a screenshot with its statuses and its days apart: only the ends can be told.
    history = ("Case Was Approved\nWe sent you a request for your Form I-485\nWe received your Form I-485, and sent you a"
               " receipt notice.\nOctober 2, 2023\nJune 6, 2023\nJanuary 4, 2023")
    r = read(history, kind="i485")
    check(r == {"i485_receipt": "2023-01-04", "i485_decided": "2023-10-02", "i485_decision": "approved"},
          f"the oldest and newest only: {r}")
    r = read(history.replace("Case Was Approved", "Biometrics Appointment Was Scheduled"), kind="i485", posted=POSTED)
    check(r is None or set(r) <= {"i485_receipt"}, f"no decision without one: {r}")

    # A long post's own timeline is read past the story after it, never when a dated line itself supposes.
    listed = ("My timeline\nI-485 filed: 03/02/2023\nBiometrics: 04/04/2023\nInterview: 08/08/2023\n"
              "The officer asked if we have health insurance.")
    r = read(listed, kind="i485")
    check(r == {"i485_receipt": "2023-03-02", "biometrics": "2023-04-04", "interview": "2023-08-08"}, f"a list: {r}")
    check(read(listed.replace("Interview: 08/08/2023", "Interview if we get one: 08/08/2023"), kind="i485") is None,
          "a supposing dated line spoils it")
    check(read("Filed 03/02/2023. If approved by 04/04/2023, great", kind="i485") is None, "a short supposing post")

    # A family petition's template: its bare words are the I-130's.
    r = read("Visa Category: IR1\nPD: April 11, 2023\nRFE: Yes (June 3, 2023)\nApproved: October 2, 2023", kind="mixed")
    check(r == {"i130_receipt": "2023-04-11", "i130_rfe_issued": "2023-06-03",
                "i130_decided": "2023-10-02", "i130_decision": "approved"}, f"the family template: {r}")
    # A notice's day is no biometrics appointment; an appointment still ahead is.
    r = read("I-485 filed 03/02/2023\nBiometrics scheduled: 03/07/2023\nBiometrics appointment:", kind="i485")
    check(r is None or "biometrics" not in r, f"the notice day: {r}")
    r = read("We received your Form I-485 09/02/2023. We scheduled you for a biometrics appointment 09/07/2023",
             kind="i485")
    check(r is None or "biometrics" not in r, f"an account's notice line: {r}")
    # Totals say nothing about a case.
    check(read("7 in 10 approvals in September 2023 were family based: 26,428 of 38,077 approvals approved",
               kind="mixed") is None, "statistics")
    r = read("My I-130 & I-485 approved today", kind="mixed")
    check(r == {"i485_decided": "2023-10-24", "i485_decision": "approved", "i130_decided": "2023-10-24",
                "i130_decision": "approved"}, f"both approved today: {r}")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

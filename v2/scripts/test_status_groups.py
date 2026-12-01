#!/usr/bin/env python3
"""The Python reader of the status rule gives every word the group the TypeScript gave it.

scripts/data/status_groups.json carries the rules (caseStatusTint's patterns, in order) and, as parity cases, every
word the site knows with the group TypeScript computed. Applying the rules here must give that same group, or a
pattern reads differently in Python's `re` than in JavaScript and the index would file a case where no page does.

    python3 scripts/test_status_groups.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import lib_status_groups as sg  # noqa: E402

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def check_dol_words() -> None:
    n = 0
    for program, words in sg.DOL_WORDS.items():
        for word, want in words.items():
            n += 1
            if sg.dol_group(word) != want["group"]:
                check(f"{program}: {word}", sg.dol_group(word), want["group"])
            if sg.dol_final(program, word) != want["final"]:
                check(f"{program}: {word} final", sg.dol_final(program, word), want["final"])
    check("every listed DOL word reads the same here", n >= 60 and not FAILURES, True)


def check_dol_edges() -> None:
    check("an empty word is other", sg.dol_group(""), "other")
    check("blank is other", sg.dol_group("   "), "other")
    check("lower case reads as DOL's capitals", sg.dol_group("certified"), "approved")
    check("spaces collapse", sg.dol_group("Post-Cert  Request Pending"), "waiting")
    check("a word nobody knows waits", sg.dol_group("SOMETHING NEW"), "waiting")
    check("a denial inside DOL's file words", sg.dol_group("DETERMINATION ISSUED - DENIED"), "denied")
    check("a Board ruling is closed", sg.dol_group("BALCA AFFIRMED"), "closed")
    check("a pending Board appeal waits", sg.dol_group("PENDING BALCA"), "waiting")
    check("seasonal words serve H-2A", sg.dol_final("h2a", "ARCHIVED"), True)
    check("an unknown word is final only by its group", sg.dol_final("perm", "SOMETHING DENIED"), True)
    check("PERM's DETERMINATION ISSUED: approved by tint, not final for the sweep",
          (sg.dol_group("DETERMINATION ISSUED"), sg.dol_final("perm", "DETERMINATION ISSUED")), ("approved", False))
    check("the same words are final for a wage request", sg.dol_final("pwd", "DETERMINATION ISSUED"), True)
    check("known words are named", (sg.is_known_dol_word("lca", "certified"), sg.is_known_dol_word("lca", "NEW")),
          (True, False))


def check_uscis() -> None:
    wrong = [t for t, key in sg.USCIS_TITLES.items()
             if sg.uscis_group(t, "waiting") != (sg.USCIS_KEY_GROUP[key]["group"], sg.USCIS_KEY_GROUP[key]["final"])]
    check("every USCIS title reads its own group, never the sample's", (len(sg.USCIS_TITLES) >= 100, wrong), (True, []))
    check("a title wins over the sample's group", sg.uscis_group("Case Was Approved", "waiting"), ("approved", True))
    check("titles match in any casing", sg.uscis_group("CASE WAS APPROVED"), ("approved", True))
    check("an evidence request waits", sg.uscis_group("Request for Additional Evidence Was Sent"), ("waiting", False))
    check("a rejection is USCIS's no", sg.uscis_group("Case Was Rejected"), ("denied", True))
    check("decided with the outcome in the letter", sg.uscis_group("Review Was Completed And Decision Issued"),
          ("other", True))
    check("an unknown title takes the sample's group", sg.uscis_group("Some New Wording", "withdrawn"),
          ("withdrawn", True))
    check("the sample's 'other' says nothing", sg.uscis_group("Some New Wording", "other"), ("other", False))
    check("nothing known is other", sg.uscis_group(None, None), ("other", False))


def main() -> int:
    check_dol_words()
    check_dol_edges()
    check_uscis()
    print()
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())

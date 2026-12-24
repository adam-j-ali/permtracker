"""The Supreme Court archive (build_supreme_court_cases.py): what it reads off the Court's lists, which cases it keeps,
and that no private person's name gets out."""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_supreme_court_cases as b  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: object = "") -> None:
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else f"  {detail}"))
    if not ok:
        failures.append(name)


LIST = """
10-1542)*       CFX    HOLDER, ATT\u2019Y GEN. V. EXAMPLEZ
10-1543)*       CFX    HOLDER, ATT\u2019Y GEN. V. SAMPLETON
                       Court: USCA-9                                 Granted: 9/27/11
                       Argument Date: 1/18/12                        Decided: 6/21/12
                       Author: J. Kagan
                       Result: REVERSED AND REMANDED


10-6549         CFY    REYNOLDS V. UNITED STATES
                       Court: USCA-3                                 Granted: 1/24/11
                       Argument Date: 10/3/11                        Decided:
"""
rows = b.parse_list(LIST, 11)
check("three cases read", [r["docket"] for r in rows] == ["10-1542", "10-1543", "10-6549"], rows)
check("bracketed cases share the days printed under the last", rows[0]["decided_on"] == rows[1]["decided_on"] == "2012-06-21"
      and rows[0]["argued_on"] == "2012-01-18" and rows[0]["granted_on"] == "2011-09-27", rows[0])
check("an undecided case has no decision day", rows[2]["decided_on"] is None and rows[2]["argued_on"] == "2011-10-03", rows[2])
check("the result is read", rows[1]["result"] == "REVERSED AND REMANDED", rows[1])

name, cap, held = b.name_case("10-1543", rows[1]["caption"], 2012)
check("the official is printed without the title, the person by initials", (name, held) == ("Holder v. S.", None), (name, held))
check("a state is printed", b.name_case("11-182", "ARIZONA V. UNITED STATES", 2012)[0] == "Arizona v. United States")
check("an official's surname outside their years is a person", "Holder" not in (b.name_case("24-1", "HOLDER V. BONDI", 2025)[0] or ""),
      b.name_case("24-1", "HOLDER V. BONDI", 2025)[0])

check("a private person with an official's surname is initials", b.name_case("15-1204", "JENNINGS V. RODRIGUEZ", 2018)[0] == "Jennings v. R.",
      b.name_case("15-1204", "JENNINGS V. RODRIGUEZ", 2018)[0])
check("and beside the official too", b.name_case("22-666", "WILKINSON V. GARLAND", 2024)[0] == "W. v. Garland",
      b.name_case("22-666", "WILKINSON V. GARLAND", 2024)[0])

check("the case's person never stays in the text", "Sampleton" not in (b.safe_text("Whether Sampleton is removable.", cap, 900) or ""))
check("someone else named in the text drops it", b.safe_text("Whether the rule of Zzyzwick applies to an alien.", cap, 900) is None)
check("a circuit and an Act are kept", b.safe_text(
    "Whether the Ninth Circuit read the Illegal Immigration Reform and Immigrant Responsibility Act correctly.", cap, 900) is not None)

for text, want in [
    ("Whether an alien may seek asylum at a port of entry.", True),
    ("Whether 8 U. S. C. \u00a71252(f)(1) bars classwide relief.", True),
    ("Whether the Alien Tort Statute reaches conduct abroad.", False),
    ("a system totally alien to our notions of justice", False),
    ("Whether Visa Inc. conspired to fix fees.", False),
    ("Whether the Attorney General may set the sentence.", False),
]:
    check(f"immigration or not: {text[:44]}", b.is_immigration(text) is want)

for result, decided, app, want in [
    (None, None, False, "Not decided yet"),
    ("REVERSED AND REMANDED", "2012-06-21", False, "Reversed"),
    ("VACATED AND REMANDED", "2012-06-21", False, "Vacated"),
    ("AFFIRMED IN PART, REVERSED IN PART", "2012-06-21", False, "Affirmed in part"),
    ("DISMISSED \u2013 Rule 46", None, False, "Dismissed"),
    (None, "2026-09-25", True, "Emergency application ruled on"),
]:
    check(f"outcome: {result}", b.outcome_of(result, decided, application=app) == want, b.outcome_of(result, decided, application=app))

q = b.parse_question("25-5 X V. Y\nDECISION BELOW: 1 F4th 1\nQUESTION PRESENTED:\nThe story goes here and it is a long one.\n"
                     "The question presented is:\nWhether an alien who is stopped at the border has arrived in the United States.\n"
                     "LIMITED TO QUESTION 1 PRESENTED BY THE PETITION.\nCERT. GRANTED 11/17/2025\n")
check("the question is what follows the story, without the grant's notes",
      q == "Whether an alien who is stopped at the border has arrived in the United States.", q)

SLIP = ("<tr><td>7</td><td>6/25/26</td><td>25-5</td><td><a href='/opinions/25pdf/25-5_a1.pdf' target='_blank' "
        "title=\"An alien &ldquo;arrives&rdquo; by crossing.\">Mullin v. Someone</a></td><td>A</td></tr>")
slip = b.parse_slips(SLIP).get("25-5") or {}
check("a slip opinion's day, file and summary", slip.get("decided_on") == "2026-06-25"
      and slip.get("opinion_url") == "https://www.supremecourt.gov/opinions/25pdf/25-5_a1.pdf" and "arrives" in (slip.get("summary") or ""), slip)
check("a bound term's page gives none", b.parse_slips("<table><tr><td>Volume 550</td></tr></table>") == {})

row = {"docket": "08-651", "decided_on": "2010-03-31", "name": "P. v. Kentucky"}
hit = {"docketNumber": "No. 08-651", "dateFiled": "2010-03-31", "absolute_url": "/opinion/1729/someone-v-kentucky/"}
link = b.opinion_link({"results": [hit]}, row)
check("CourtListener's link carries our name for the case, never the person's", link is not None and "/opinion/1729/" in link and "someone" not in link, link)
check("another day's opinion isn't this case's", b.opinion_link({"results": [{**hit, "dateFiled": "2009-01-01"}]}, row) is None)
check("two candidates are no answer", b.opinion_link({"results": [hit, {**hit, "absolute_url": "/opinion/9/x/"}]}, row) is None)
check("docket pages before the new system", b.docket_url("08-651").endswith("/docketfiles/08-651.htm")
      and b.docket_url("25-5").endswith("/public/25-5.html"))

print(f"\n{len(failures)} failed" if failures else "\nall passed")
raise SystemExit(1 if failures else 0)

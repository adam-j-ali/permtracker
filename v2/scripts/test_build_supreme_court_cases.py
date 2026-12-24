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

ORDERED = b.parse_list("""
16-1436         CFX    TRUMP, PRESIDENT OF U.S. V. INT\u2019L REFUGEE ASSISTANCE PROJECT
                       Court: USCA-4                       Granted: 6/26/17
                       Order: 10/10/17 \u2013 JUDGMENT VACATED AND CASE REMANDED WITH
                              INSTRUCTIONS TO DISMISS AS MOOT


18-588 )2 CFX   TRUMP, PRESIDENT OF U.S. V. NAACP
                       Court: USCA-DC                      Granted: 6/28/19
                       Order: 10/1/19 \u2013 MOTION FOR DIVIDED ARGUMENT GRANTED
""", 17)
check("a case ended by an order has its day and result", ORDERED[0]["decided_on"] == "2017-10-10"
      and b.outcome_of(ORDERED[0]["result"], ORDERED[0]["decided_on"], application=False) == "Vacated", ORDERED[0])
check("an order about the argument ends nothing", ORDERED[1]["decided_on"] is None and ORDERED[1]["result"] is None, ORDERED[1])
check("the bracket's number isn't part of the name", b.name_case("18-588", ORDERED[1]["caption"], 2020)[0] == "Trump v. NAACP",
      b.name_case("18-588", ORDERED[1]["caption"], 2020)[0])
check("an old case with no ruling isn't called undecided", b.outcome_of(None, None, application=False, past=True) == "No ruling listed")

NOTED = """QUESTION PRESENTED:
Whether a conviction bars a noncitizen from applying for relief from removal.
PRESS RELEASE OF MARCH 16, 2020
IN KEEPING WITH PUBLIC HEALTH PRECAUTIONS
"""
check("the Court's notes after a question aren't part of it",
      b.parse_question(NOTED) == "Whether a conviction bars a noncitizen from applying for relief from removal.", b.parse_question(NOTED))
TWO = b.parse_list("""
22-23 )1    CFX    SAMPLETON V. GARLAND
22-331)2    CFX    GARLAND V. EXAMPLEZ-ZYWICK
                   Courts: 1USCA-4; 2USCA-9             Granted: 1/13/23
                   Argument Date: 4/17/23               Decided: 6/22/23
""", 22)
check("two courts under a bracket stay out of the name", TWO[1]["caption"] == "GARLAND V. EXAMPLEZ-ZYWICK" and TWO[0]["granted_on"] == "2023-01-13", TWO)

STORY = """QUESTION PRESENTED:
1. The Clause was adopted long ago, and an order was issued under it. The question presented is whether the order
complies with 8 U.S.C. 1401(a).
"""
check("a numbered story isn't the question", b.parse_question(STORY) == "The question presented is whether the order complies with 8 U.S.C. 1401(a).",
      b.parse_question(STORY))
ruled = b.name_case("26A560", "MULLIN V. FRIENDS OF THE RUIDOSA CHURCH", 2026)[1]
check("an organization's words aren't blanked out of its summary", b.safe_text("The Government is entitled to a stay of the injunction.", ruled, 900)
      == "The Government is entitled to a stay of the injunction.", b.safe_text("The Government is entitled to a stay of the injunction.", ruled, 900))

name, cap, held = b.name_case("10-1543", rows[1]["caption"], 2012)
check("the official is printed without the title, the person by initials", (name, held) == ("Holder v. S.", None), (name, held))
check("a state is printed", b.name_case("11-182", "ARIZONA V. UNITED STATES", 2012)[0] == "Arizona v. United States")
check("an official's surname outside their years is a person", "Holder" not in (b.name_case("24-1", "HOLDER V. BONDI", 2025)[0] or ""),
      b.name_case("24-1", "HOLDER V. BONDI", 2025)[0])

check("a private person with an official's surname is initials", b.name_case("15-1204", "JENNINGS V. RODRIGUEZ", 2018)[0] == "Jennings v. R.",
      b.name_case("15-1204", "JENNINGS V. RODRIGUEZ", 2018)[0])
check("and beside the official too", b.name_case("22-666", "WILKINSON V. GARLAND", 2024)[0] == "W. v. Garland",
      b.name_case("22-666", "WILKINSON V. GARLAND", 2024)[0])

# A surname many people share is an official's only with the office beside it, or on a case a person has read.
for docket, listed, slip, year, want in [
    ("30-1", "JOHNSON V. GARLAND", None, 2022, "J. v. G."),
    ("30-2", "GARLAND, ATT\u2019Y GEN. V. JOHNSON", None, 2022, "Garland v. J."),
    ("30-3", "GONZALES V. HOLDER, ATT\u2019Y GEN.", None, 2010, "G. v. Holder"),
    ("30-4", "HOLDER V. GARLAND", None, 2011, "H. v. G."),
    ("30-5", "BARR, ATT\u2019Y GEN. V. SAMPLETON", "Barr v. Sampleton", 2020, "Barr v. S."),
    ("30-6", "TRUMP, PRESIDENT OF U.S. V. HAWAII", None, 2018, "Trump v. Hawaii"),
    ("19-896", "JOHNSON V. SAMPLETON", None, 2022, "Johnson v. S."),
    ("30-7", "SAMPLETON V. BONDI", None, 2025, "S. v. Bondi"),
]:
    got = b.name_case(docket, slip or listed, year, listed=listed)[0]
    check(f"whose name is printed: {listed}", got == want, got)

check("a text's first word can be a name too", b.safe_text("Zzyzwick asks whether an alien may stay.", cap, 900) is None)
check("a short name in capitals isn't an acronym", b.safe_text("WHETHER ZZYZK MAY STAY.", cap, 900) is None)
together = b.heard_together(rows)
check("cases bracketed together share their people", together["10-1542"] == together["10-1543"] == {"10-1542", "10-1543"}
      and together.get("10-6549", {"10-6549"}) == {"10-6549"}, together)
others = b.people_of([{"docket": "30-9", "caption": "HOLDER, ATT\u2019Y GEN. V. EXAMPLEZ"}], 2012)
cap.people += others
check("a person from the case heard beside it is initials too", "Examplez" not in (b.safe_text("Whether Examplez is removable.", cap, 900) or "Examplez")
      and b.safe_text("Whether Examplez is removable.", cap, 900) is not None, b.safe_text("Whether Examplez is removable.", cap, 900))

check("the case's person never stays in the text", "Sampleton" not in (b.safe_text("Whether Sampleton is removable.", cap, 900) or ""))
check("someone else named in the text drops it", b.safe_text("Whether the rule of Zzyzwick applies to an alien.", cap, 900) is None)
check("a circuit and an Act are kept", b.safe_text(
    "Whether the Ninth Circuit read the Illegal Immigration Reform and Immigrant Responsibility Act correctly.", cap, 900) is not None)

# A rerun: a text held back clears what was stored, a file that's merely gone doesn't, a held caption goes.
STORED = {"docket": "9-1", "name": "S. v. Holder", "question": "old question", "summary": "old summary", "opinion_url": "https://x/old"}
NEW = {**{c: None for c in b.COLUMNS}, "docket": "9-1", "name": "S. v. Holder"}
merged = b.merge({**NEW, "withheld": {"question"}}, STORED)
check("a question held back is cleared", merged["question"] is None, merged)
check("a summary the Court no longer serves is kept", merged["summary"] == "old summary" and merged["opinion_url"] == "https://x/old", merged)
renamed = b.merge({**NEW, "name": "S. v. H.", "withheld": set()}, STORED)
check("a case printed under another name keeps no old text", [renamed[k] for k in ("question", "summary", "opinion_url")] == [None] * 3, renamed)
check("new text wins", b.merge({**NEW, "summary": "new", "withheld": set()}, STORED)["summary"] == "new")
check("a text kept from before passes today's name rule or goes",
      b.merge({**NEW, "withheld": set()}, {**STORED, "summary": "Whether Zzyzwick may stay."})["summary"] is None)


class FakeDb:
    def __init__(self, stored):
        import sqlite3
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.execute(b.DDL)
        for r in stored:
            full = {**{c: None for c in b.COLUMNS}, "term": 2010, "outcome": "Reversed", "docket_url": "u", "read_on": "2026-12-01", **r}
            self.c.execute(f"INSERT INTO {b.TABLE} VALUES ({','.join('?' * len(b.COLUMNS))})", [full[c] for c in b.COLUMNS])


fake = FakeDb([STORED, {**STORED, "docket": "9-2"}, {**STORED, "docket": "9-3"}, {**STORED, "docket": "9-4"}])
fresh = {**NEW, "term": 2010, "outcome": "Reversed", "docket_url": "u", "read_on": "2026-12-24", "withheld": {"question", "summary"}}
stored = [dict(r) for r in fake.c.execute(f"SELECT * FROM {b.TABLE}")]
for sql, args in b.statements([fresh], stored, {"9-1": "S. v. Holder", "9-2": None, "9-3": "S. v. H."}):
    fake.c.execute(sql, args)
left = {r["docket"]: dict(r) for r in fake.c.execute(f"SELECT * FROM {b.TABLE}")}
check("the stored texts are gone from the table", left["9-1"]["question"] is None and left["9-1"]["summary"] is None, left["9-1"])
check("a case whose caption is now held is deleted", "9-2" not in left, left)
check("a case read again under another name is renamed and loses its texts",
      left["9-3"]["name"] == "S. v. H." and left["9-3"]["question"] is None and left["9-3"]["opinion_url"] is None, left["9-3"])
check("a case this run didn't read stays as it was", left["9-4"]["question"] == "old question", left["9-4"])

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

check("the weekly run reads the newest lists on the page", b.newest_terms({7: "", 26: "", 24: "", 25: ""}, 3) == [24, 25, 26])

# The server has no pdftotext: pdfplumber's words are set out the same way (page_lines, hyphens_back).
word = lambda text, x0, top, size=11.0: {"text": text, "x0": x0, "x1": x0 + 5.5 * len(text), "top": top, "bottom": top + size}  # noqa: E731
PAGE = [word("18-1", 50, 100), word("CFX", 95, 100), word("SMITH", 130, 100), word("V.", 162, 100), word("BARR", 178, 100),
        word("Court:", 130, 112), word("USCA-9", 166, 112), word("Granted:", 300, 112), word("6/25/18", 348, 112),
        word("Argument", 130, 124), word("Date:", 178, 124), word("11/7/18", 210, 124), word("Decided:", 300, 124), word("3/26/19", 348, 124),
        word("Result:", 130, 136), word("1", 172, 134, 7.0), word("AFFIRMED", 178, 136), word("- 7 -", 250, 160)]
laid = b.page_lines(PAGE)
got = b.parse_list(laid, 18)
check("a page laid out from its words reads as a list", len(got) == 1 and got[0]["caption"] == "SMITH V. BARR"
      and (got[0]["granted_on"], got[0]["argued_on"], got[0]["decided_on"]) == ("2018-06-25", "2018-11-07", "2019-03-26"), (laid, got))
check("a raised footnote mark stays on its line", got[0]["result"].replace(" ", "") == "1AFFIRMED", got[0]["result"])
check("the page number isn't part of a result", b.tidy_result("AFFIRMED\n   - 7 -") == "AFFIRMED" == b.tidy_result("AFFIRMED -7-"))
glyph = lambda width: {"text": " ", "x0": 0.0, "x1": width, "fontname": "F", "size": 13.0}  # noqa: E731
blanks = [glyph(2.9), glyph(3.95), glyph(6.5)]
b.hyphens_back(blanks)
check("a hyphen the file calls a blank comes back, a wide gap doesn't", [c["text"] for c in blanks] == [" ", "-", " "], blanks)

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

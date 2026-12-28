#!/usr/bin/env python3
"""What a job posting is taken to say (lib_job_postings.py): sponsorship, and the state the job is in.

A wrong yes or no changes whether someone applies, so anything unclear has to say nothing. Every posting is made up.
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lib_job_postings as lp  # noqa: E402

fails: list[str] = []


def check(got, want, what):
    good = got == want
    print(("  ok   " if good else "  FAIL ") + f"{want!s:5} {what}" + ("" if good else f"  (got {got!r})"))
    if not good:
        fails.append(what)


SAYS_YES = [
    "Visa sponsorship is available for this role.", "We offer visa sponsorship.", "<p>We will sponsor H-1B visas.</p>",
    "H1B and OPT sponsorship available!", "Visa sponsorship available", "Visa Sponsorship: Yes", "Visa Sponsorship: H1B Available",
    "We do sponsor visas.", "We are happy to sponsor H1-B visas.", "The company provides green card sponsorship.",
    "Acme will consider applicants who are non-US citizens and will provide green card sponsorship.",
    "Acme sponsors work visas.", "Sponsorship is available for this position and other roles.", "We'll sponsor your H-1B visa.",
    "&lt;p&gt;We offer visa&amp;nbsp;sponsorship.&lt;/p&gt;",
]
SAYS_NO = [
    "We are not able to sponsor visas for this position.", "Visa sponsorship is not available.",
    "You must be authorized to work in the US without sponsorship.",
    "Candidates must not require sponsorship for employment visa status now or in the future.",
    "Visa sponsorship is not available at this time.", "We are unable to sponsor visas at this time.",
    "However, we are not able to sponsor visas or take over sponsorship at this time.",
    "This opening is not eligible for visa sponsorship at this time; we will consider candidates with work authorization that does not require employment-based visa sponsorship.",
    "This role is not open to visa sponsorship or transfer of visa sponsorship.", "No visa sponsorship.", "No immigration sponsorship or transfer available for this role.",
    "Do we offer visa sponsorship? No.", "Do you offer visa sponsorship? Not at this time.", "Visa sponsorship available: No", "Visa Sponsorship Offered? No",
    "Visa sponsorship: not available", "Visa sponsorship: none", "We cannot provide sponsorship at this time.", "Please note this role is not eligible for sponsorship",
    "We can't consider candidates who now or in the future will require visa sponsorship.", "Applicants who require visa sponsorship will not be considered.",
    "Authorized to work in the USA (visas sponsorship not available)", "V<b>isa</b> sponsorship is NOT provided for this position.",
    "Applicants must already possess valid U.S. work authorization that will not require sponsorship now or in the future.",
    "We do not sponsor or take over sponsorship of employment visas for this role.", "Acme does not provide sponsorship for employment-based work visas.",
    "The employer won’t sponsor applicants for work visas.", "We are not currently sponsoring visas.", "Must be eligible to work in the U.S. without employer sponsorship.",
    "This position is ineligible for visa sponsorship.", "This role does not qualify for visa sponsorship.",
    "Acme does not sponsor work visas including but not limited to H-1B.", "Candidates who require visa sponsorship need not apply.",
]
SAYS_NOTHING = [
    "", "Do you require visa sponsorship?", "Will you now or in the future require sponsorship for employment visa status?",
    "The company may, but is not obligated to, sponsor a visa.", "Visa sponsorship is not guaranteed.", "We may be able to sponsor a visa.",
    "Visa sponsorship is considered case by case.", "H1B sponsorship available for eligible candidates", "We sponsor visas for the right candidate.",
    "Visa sponsorship is available for some roles.", "We offer visa sponsorship for senior engineers only.",
    "We offer visa sponsorship, but this position isn't eligible.", "We offer visa sponsorship. However, this role is not eligible.",
    "We offer visa sponsorship. We are unable to sponsor visas for this role.", "We offer visa sponsorship in the U.S. only for senior roles.",
    "If you do not have work authorization, we will sponsor your visa.", "If we sponsor your visa, you agree to stay two years.",
    "Where visa sponsorship is available, the recruiter will say so.", "Ask whether visa sponsorship is available.",
    "We are unable to sponsor new H-1B visas but can transfer an existing one.", "We don't sponsor new visas. We do accept H-1B transfers.",
    "We do not sponsor visas for most roles.", "We do not typically sponsor visas.", "We do not sponsor visas. Exceptions may be made.",
    "This position does not require visa sponsorship.", "You can apply with or without visa sponsorship.", "Candidates who do not need visa sponsorship are preferred.",
    "We hire without regard to immigration status or need for sponsorship.", "We do not discriminate against applicants who need visa sponsorship.",
    "You will not be denied visa sponsorship because of your nationality.", "You will not be disqualified for needing visa sponsorship.",
    "We don't just offer visa sponsorship, we also pay the fees.", "Benefits include but are not limited to visa sponsorship.",
    "Green card sponsorship is available after one year.", "There is no limit on visa sponsorship.",
    "We offer visa sponsorship to our employees in the Netherlands.", "Visa sponsorship is only available in Canada.",
    # sponsoring something else, or as the job itself
    "We sponsor events and local meetups.", "We cannot provide event sponsorship.", "We offer Visa debit cards through our sponsor bank.",
    "You will provide visa sponsorship support to managers.", "We are hiring someone who will provide visa sponsorship advice.",
    "Your authorization to receive software without sponsorship for an export license.", "Must hold a clearance; we cannot sponsor a clearance.",
    "Build executive sponsorship without losing momentum.", "Company-sponsored health plan for eligible employees.",
]
for want, sentences in (("yes", SAYS_YES), ("no", SAYS_NO), (None, SAYS_NOTHING)):
    for words in sentences:
        check(lp.sponsorship(words, "Engineer", "Acme"), want, repr(words))

INTERNS = "Visa sponsorship is not available for our internship positions."
check(lp.sponsorship(INTERNS, "Senior Engineer"), None, "a line about interns, in an engineer's posting")
check(lp.sponsorship(INTERNS, "Engineering Intern"), "no", "the same line, in an intern's")

# The place. `known` is what the lookup in DOL's own filings gave back.
KNOWN = {("CA", "NEWARK"), ("CA", "SAN FRANCISCO"), ("NY", "NEW YORK"), ("OR", "PORTLAND"), ("GA", "ATLANTA"), ("WA", "VANCOUVER"), ("WA", "SEATTLE"),
         ("MO", "ST LOUIS"), ("MO", "KANSAS CITY"), ("MD", "CALIFORNIA"), ("DC", "WASHINGTON"), ("TX", "AUSTIN"), ("IL", "CHICAGO")}
for place, want in (
    ("Newark, CA", (["CA"], True)), ("Newark, California, United States", (["CA"], True)), ("San Francisco", (["CA"], True)),
    ("San Francisco, CA \u2022 New York, NY \u2022 United States", (["CA", "NY"], True)), ("New York, New York", (["NY"], True)),
    ("Austin, Texas; Remote", (["TX"], True)), ("Portland, OR (Hybrid)", (["OR"], True)), ("Vancouver, Washington", (["WA"], True)),
    ("St. Louis, MO", (["MO"], True)), ("Kansas City, MO", (["MO"], True)), ("California, MD", (["MD"], True)), ("Washington, D.C.", (["DC"], True)),
    ("Chicago, IL 60607, United States", (["IL"], True)), ("US-CA-Campbell-254", (["CA"], True)), ("Remote - Texas", (["TX"], True)),
    ("London, United Kingdom; New York, NY", (["NY"], True)), ("Atlanta, Georgia", (["GA"], True)), ("San Francisco or Seattle", (["CA", "WA"], True)),
    # American, and no state said
    ("Remote, United States", ([], True)), ("United States", ([], True)), ("Washington, United States", ([], True)), ("US, CA", ([], True)),
    # abroad, though the letters or the name are a state's
    ("Amsterdam, NH", ([], False)), ("Bangalore, IN", ([], False)), ("Toronto, ON, Canada", ([], False)), ("Vancouver, CA", ([], False)),
    ("Berlin, DE", ([], False)), ("London", ([], False)), ("Mexico City", ([], False)),
    # not clear
    ("Hilversum, NH", ([], None)), ("Tbilisi, Georgia", ([], None)), ("Georgia", ([], None)), ("Washington", ([], None)), ("Hybrid", ([], None)),
    ("Remote", ([], None)), ("Portland", ([], None)), ("San Jose", ([], None)), ("Casablanca, MA", ([], None)), ("N/A", ([], None)), ("", ([], None)),
):
    asked = lp.pairs(place)
    check(lp.states_in(place, asked & KNOWN), want, f"place {place!r}")

ASHBY = {"location": "Remote - USA", "address": {"postalAddress": {"addressLocality": "Reno", "addressRegion": "Nevada", "addressCountry": "United States"}}}
check(lp.read_place("ashby", ASHBY, set()), {"place": "Remote - USA", "states": [], "us": True, "remote": True}, "a remote job isn't in its company's state")
check(lp.read_place("ashby", {**ASHBY, "location": "Main office"}, set())["states"], ["NV"], "an office's own address names its state")
check(lp.read_place("greenhouse", {"location": {"name": "Hybrid"}, "offices": [{"name": "A", "location": "Austin, TX, United States"}]}, KNOWN),
      {"place": "Austin, TX, United States (hybrid)", "states": ["TX"], "us": True, "remote": False}, "how, and the office says where")
STUDIOS = {"location": {"name": "United States - Studios"}}
KNOWN = {("KS", "TOPEKA"), ("TX", "AUSTIN")}
for title, states, what in (("Studio Coach - Topeka, KS", ["KS"], "a title names the state its list doesn't"),
                            ("Payroll Analyst (Austin, TX)", ["TX"], "in brackets too"),
                            ("Registered Nurse - Nights, OR", [], "an operating room isn't Oregon"),
                            ("Director, IT", [], "nor is a team a state")):
    check(lp.read_place("greenhouse", STUDIOS, KNOWN, title)["states"], states, what)
check(lp.read_place("greenhouse", {"location": {"name": "Austin, TX"}}, KNOWN, "Coach - Topeka, KS")["states"], ["TX"], "the list's own place comes first")
check(lp.read_place("lever", {"country": "IE", "categories": {"location": "Dublin"}}, KNOWN, "Lead - Austin, TX")["states"], [], "a job abroad keeps its country")
check(lp.read_place("lever", {"country": "IE", "categories": {"location": "Dublin"}}, set())["us"], False, "the list's own country counts")

sys.exit(1 if fails else 0)

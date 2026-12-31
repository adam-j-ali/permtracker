"""One case per person, whichever sources reported it: the merge behind every reported-cases list on the site.

People report their own green card dates in several places: our timeline form and consulate reports, community sheets,
VisaStats' tracker, Reddit threads, Telegram chats and Facebook groups. One person often appears in several, each holding some of the
dates. `merge` folds the records into cases, filling each case's gaps from every source that holds it, and keeps two
records apart whenever they can't be shown to be the same person.

The rules, in order:

1. One person's records inside one source fold first (the same Reddit author or Telegram sender, `person`); the newer
   record wins a correction, and the correction is noted in `conflicts`.
2. Two rows of one source are two people (a sheet's rows, a tracker's rows), so a case holds one record per source.
3. A record joins a case when they agree on THREE distinct dates (a day typed one day apart agrees, for typing by hand;
   one day typed into two columns counts once) and contradict on nothing, and no other case matches it as well.
   Three, because whole batches share two: an office transfers dozens of cases on one day, received on one day.
4. A record that agrees on two dates, adds nothing the case lacks, and fits only that case joins it as `likely`.
   It adds nothing, so joining can't put a wrong date on anyone. Two dates never carry a new date onto a case: a wrong
   approval on someone's timeline is worse than counting them twice.
5. Anything else is its own case. A case that agrees with another on two dates is linked in `possible_dupes`, and one
   that adds nothing to such a case isn't counted twice (`count_people`).

A contradiction is a date more than a day apart, another month, another office, centre or post, another category
(EB-2 NIW refines EB-2; EB-3 contradicts it), another country (a specific country refines "rest of world" unless it
has its own line), or approved against denied. A missing value never contradicts.

A record from a source that doesn't show (a private timeline) only stops a repeat: it can join a case, and none of its
own values reach what's shown.
"""
from __future__ import annotations

import datetime as dt
import re
from collections import Counter, defaultdict
from collections.abc import Collection

# The work permits that rest on asylum, TPS or parole: shared here only once the Privacy Policy names them
# (convex/lib/communityTimeline.ts STATUS_PAPERS_OPEN), each a first card or a renewal.
STATUS_EADS = ("ead_asylum", "ead_tps", "ead_parole")
STATUS_DATES = tuple(f"{k}_{d}" for k in STATUS_EADS for d in ("filed", "approved", "card"))
STATUS_ROUNDS = tuple(f"{k}_round" for k in STATUS_EADS)
EAD_ROUNDS = ("first", "renewal")

# The dates a case can hold. Every one is "YYYY-MM-DD", or "YYYY-MM" when only the month was given.
DATE_FIELDS = (
    # Before PERM: the H-1B and its LCA, then the wage request. An H-1B's evidence request, issued and answered,
    # restarts premium processing's clock, so it's kept beside the filing and the decision.
    "h1b_filed", "h1b_rfe_issued", "h1b_rfe_answered", "h1b_decided", "lca_certified", "pwd_filed", "pwd_issued",
    # A family-based case's petition (the I-130), filed and decided, and the day the National Visa Center opened its
    # case (the welcome letter or the case number) when it goes on to a consulate.
    "i130_receipt", "i130_interview", "i130_decided", "nvc_case",
    # PERM.
    "perm_filed", "perm_audit", "perm_rfi", "perm_rfi_answered", "perm_decided", "priority_date",
    # The I-140, and the day premium processing was asked for when it came after filing.
    "i140_receipt", "i140_premium_on", "i140_rfe_issued", "i140_rfe_answered", "i140_noid_issued", "i140_decided",
    # Adjustment at a USCIS office.
    "i485_receipt", "biometrics", "ead", "ap", "i485_rfe_issued", "i485_rfe_answered", "i485_noid_issued", "transfer",
    # The day USCIS scheduled the interview or sent its notice (kept since Dec 22 2026), then the interview itself.
    "interview_scheduled", "interview", "i485_decided",
    # The day the card was made (ordered or produced), apart from the day it came in the mail.
    "card_made", "card",
    # Or the consular path.
    "nvc_welcome", "nvc_fees_paid", "ds260_submitted", "nvc_complete", "consular_scheduled", "consular_interview",
    # After the consulate's interview: the 221(g) (its reason in `hold_reason`), the documents it asked for sent, the
    # visa, the passport back with it, and the entry to the US (convex/lib/communityTimeline.ts CONSULATE_STEPS_OPEN).
    "consular_admin_processing", "consular_documents_sent", "visa_issued", "passport_returned", "us_entry",
    # A spouse's H-4 papers while the case runs: the extension (I-539) and the work permit, each filed and approved.
    "h4_filed", "h4_approved", "h4_ead_filed", "h4_ead_approved",
    # Other papers beside the case (PAPER_DATES).
    "i485j_filed", "i485j_approved", "opt_filed", "opt_approved", "opt_card", "stem_filed", "stem_approved", "stem_card",
    "i539_filed", "i539_approved",
    # A relative's petition's own evidence request, a fiancé(e)'s I-129F and an O-1 petition.
    "i130_rfe_issued", "i130_rfe_answered", "i129f_filed", "i129f_rfe", "i129f_rfe_answered", "i129f_approved", "o1_filed", "o1_approved",
    # The evidence requests on a work permit, citizenship and the removal of conditions: sent, and answered.
    "i765_rfe_issued", "i765_rfe_answered", "n400_rfe_issued", "n400_rfe_answered", "i751_rfe_issued",
    # After the green card: the conditions removed, and citizenship to the oath.
    "i751_filed", "i751_biometrics", "i751_interview", "i751_approved", "i751_denied",
    "n400_filed", "n400_biometrics", "n400_interview", "n400_approved", "n400_denied", "n400_oath",
    # TPS (the I-821) and DACA (the I-821D), from saved cases that count.
    "i821_filed", "i821_biometrics", "i821_approved", "i821d_filed", "i821d_biometrics", "i821d_approved",
    # An asylee's relative petition, and the three reviews of a prevailing wage, each asked for and answered.
    "i730_filed", "i730_approved", "wage_redetermination_asked", "wage_redetermination_answered", "wage_director_asked",
    "wage_director_answered", "wage_balca_asked", "wage_balca_answered",
    # A PERM's audit answered and DOL's first decision after it, then a reconsideration and an appeal of a denial, each
    # asked for and answered: from saved cases whose account agreed to these by name.
    "perm_audit_answered", "perm_audit_decided", "perm_reconsideration_asked", "perm_reconsideration_answered",
    "perm_appeal_asked", "perm_appeal_answered",
    # A work permit that rests on a pending asylum case, TPS or parole (its first card or a renewal in `<kind>_round`).
    *STATUS_DATES,
)
# Papers beside a green card case, never a step of it: the I-485's Supplement J, a student's OPT and STEM OPT work
# permits, and an I-539 that isn't an H-4's (its kind in `i539_kind`). A person who gave only these has no green card
# case to list or count (`on_the_road`).
PAPER_DATES = ("i485j_filed", "i485j_approved", "opt_filed", "opt_approved", "opt_card", "stem_filed", "stem_approved",
               "stem_card", "i539_filed", "i539_approved", "i129f_filed", "i129f_rfe", "i129f_rfe_answered", "i129f_approved", "o1_filed", "o1_approved",
               "i765_rfe_issued", "i765_rfe_answered", "n400_rfe_issued", "n400_rfe_answered", "i751_rfe_issued",
               "i751_filed", "i751_biometrics", "i751_interview", "i751_approved", "i751_denied",
               "n400_filed", "n400_biometrics", "n400_interview", "n400_approved", "n400_denied", "n400_oath",
               "i821_filed", "i821_biometrics", "i821_approved", "i821d_filed", "i821d_biometrics", "i821d_approved",
               "i730_filed", "i730_approved", "wage_redetermination_asked", "wage_redetermination_answered",
               "wage_director_asked", "wage_director_answered", "wage_balca_asked", "wage_balca_answered",
               "perm_audit_answered", "perm_audit_decided", "perm_reconsideration_asked", "perm_reconsideration_answered",
               "perm_appeal_asked", "perm_appeal_answered", "h4_filed", "h4_approved", "h4_ead_filed", "h4_ead_approved",
               *STATUS_DATES)
I539_KINDS = ("visitor", "student", "l2")
# What a case is, compared for contradictions and never counted toward a match.
IDENTITY_FIELDS = ("category", "office", "center", "post", "chargeability")
DECISION_FIELDS = ("h1b_decision", "i130_decision", "perm_decision", "i140_decision", "i485_decision", "consular_outcome")
# Carried along, never compared: what a source adds about the wait (a sheet's "visa available", the status held
# while waiting, a priority date given in words), and a post's basis when it can't be told ("unclear": it names a
# family petition and an employment one as its own, so the figures count it in neither group until a source gives its
# category; lib_post_dates.post_basis).
OTHER_FIELDS = ("premium", "i140_rfe", "visa_available", "nonimmigrant_status", "priority_note", "h4_ead_route", "basis",
                # A family case's own category (FAMILY_LINES), kept since Dec 22 2026 beside "Family", which the
                # group figures read. Never compared: a petition moves from F2B to F1, or F2A to an immediate
                # relative, when the relative becomes a citizen.
                "family_line",
                # The H-1B petition's premium processing, in the I-140's words (PREMIUMS): its own field, since a
                # post's premium is often the other petition's.
                "h1b_premium",
                # The premium of each paper that can have it (8 CFR 106.4: a change to student or exchange status on
                # the I-539, and an OPT or STEM OPT work permit), and which kind of I-539 it was.
                "opt_premium", "stem_premium", "i539_premium", "o1_premium", "i539_kind",
                # A biometrics appointment or an interview that wasn't the usual one (STEP_NOTES): said, never a day.
                "biometrics_how", "interview_how",
                # Why the consulate held the visa under 221(g) (HOLD_REASONS), beside the day it did.
                "hold_reason",
                # Whether a DACA request was the first one or a renewal.
                "i821d_round",
                # Whether the work permit given was a first one or a renewal: the I-485's and the H-4's.
                "ead_round", "h4_ead_round",
                *STATUS_ROUNDS)
# USCIS reused earlier biometrics or took none; an interview it waived, or one a shared timeline says was held and gives no day for.
STEP_NOTES = {"biometrics_how": ("reused", "waived"), "interview_how": ("held", "waived")}
# Whether a post's own words for these are kept. The Privacy Policy's "Posts people share about their own cases" names
# them (policy-covers-switches.test.ts), live since Dec 25 2026.
STEP_NOTES_OPEN = True
PREMIUM_FIELDS = ("premium", "h1b_premium", "opt_premium", "stem_premium", "i539_premium", "o1_premium")
META_FIELDS = ("source", "key", "person", "as_of", "checked", "shows")
# What a record holds as a list: the account updates a post reports ({"on", "form" or None, "code" or None},
# lib_post_updates). Never compared between records; a person's posts add to it (union_updates).
LIST_FIELDS = ("updates",)
# No account update is older than this. The accounts that show updates and their codes are recent: beyond typed years
# gone wrong, every update the sheets and VisaStats list is from 2024 on. An account's own answer also lists a case's
# events back to its filing, so the floor leaves the oldest pending cases their room. An earlier "update" is a priority
# date, a filing day or a typo.
UPDATES_FROM = "2019-01-01"
UPDATE_CODE = re.compile(r"[A-Z][A-Z0-9]{1,5}")  # convex/lib/communityTimeline.ts TYPED_CODE
UPDATE_FORMS = ("I-485", "I-140", "I-765", "I-131", "I-130", "I-485J")
FIELDS = DATE_FIELDS + IDENTITY_FIELDS + DECISION_FIELDS + OTHER_FIELDS
# A day shared for one figure and nothing else, "YYYY-MM-DD": the day a timeline's author was told their interview was
# scheduled (convex/lib/communityTimeline.ts INTERVIEW_SCHEDULED_OPEN), read only by how much notice people get. Never
# compared, never stored with a case and on no list, unlike `interview_scheduled`, the same day from a public report.
# The two after it: how a notice of intent to deny on the form ended, by its author's own word (NOID_ENDS), read only by
# the count of those notices.
# Then the consulate a timeline's author picked (CONSULATE_OPEN), read only by that consulate's own figures, and never
# `post`, the consulate a public report names.
# Then the status its author holds while waiting (HELD_STATUS_OPEN), and whether that person had a request for
# evidence, read only by the totals by status (lib_reported_summary.held_status_view), and never `nonimmigrant_status`,
# what a public sheet's row says.
# The last: the month of the priority date a timeline's author gave (PRIORITY_DATE_OPEN), read only by the totals by priority
# date (lib_reported_summary.priority_date_view), and never `priority_date`, which is searched and matches repeats.
# And what only a TPS or DACA timeline shared on its own gives (convex/lib/formTimeline.ts), read by that form's figures alone.
STATUS_FORM_DATES = ("i821_rfe", "i821_denied", "i821d_rfe", "i821d_denied", "i821d_ead")
# Another USCIS form shared on its own (scripts/data/other_forms.json): which one, its visa class, premium and days.
OTHER_FORM_DATES = ("form_filed", "form_biometrics", "form_rfe", "form_rfe_answered", "form_interview", "form_approved",
                    "form_denied")
# What a post about one form shared on its own holds (lib_post_dates.own_form), stored as it is read.
POST_FORM_FIELDS = ("form_code", "form_class", *OTHER_FORM_DATES)
FIGURE_FIELDS = ("interview_told", "i140_noid_end", "i485_noid_end", "consulate", "held_status", "held_rfe", "priority_given",
                 *STATUS_FORM_DATES, "i821_round", "tps_country", "form_code", "form_class", "form_premium", *OTHER_FORM_DATES)
# The days two records can agree on: a green card case's, and a shared form's (told apart by form_code).
MATCH_FIELDS = (*DATE_FIELDS, *OTHER_FORM_DATES)
# convex/lib/communityTimeline.ts HELD_STATUSES.
HELD_STATUSES = ("h1b", "h4", "l", "f", "j", "o", "tn", "e")
NOID_ENDS = ("approved", "denied", "pending")
PLACE_RE = re.compile(r"^[a-z0-9-]{2,60}$")

DECISIONS = ("approved", "denied", "withdrawn", "pending")
# A consulate's outcomes: a 221(g) is a hold for more documents, after which the visa is issued or refused.
CONSULAR_OUTCOMES = ("issued", "refused", "221g", "approved", "pending")
# How far along an outcome is: a later one replaces an earlier one, and never contradicts it. "approved" is a
# consulate's approval at the window, before the visa is printed.
CONSULAR_PROGRESS = {"pending": 0, "221g": 1, "approved": 1}
DECISION_PROGRESS = {"pending": 0}
# Premium processing, most specific first: from the filing, added later, said yes with no timing, or not used.
PREMIUMS = ("with filing", "after filing", "yes", "none")
PREMIUM_DETAIL = {"with filing": 3, "after filing": 3, "yes": 2, "none": 1}
# Whether an I-140 got a request for evidence or a notice of intent to deny: a yes beats "none" (it came later).
I140_RFE = ("noid", "rfe", "none")
I140_RFE_DETAIL = {"noid": 3, "rfe": 2, "none": 1}
# How the H-4 work permit went in: with the I-539 extension, or on its own (USCIS posts the two as separate times).
H4_EAD_ROUTES = ("with-i539", "alone")
BASES = ("unclear",)
# Why a consulate held a visa, as its reports and the timelines say it (convex/lib/holdReasons.ts).
HOLD_REASONS = ("documents", "admin", "public-charge", "not-told")
# The family categories: an immediate relative of a US citizen, and the four preferences as the bulletin prints them.
FAMILY_LINES = ("IR", "F1", "F2A", "F2B", "F3", "F4")
_LINE_START = re.compile(r"\s*(?:(ir|cr)[- ]?\d|f[- ]?(1|2[ab]|3|4))\b", re.I)
_LINE_IN_WORDS = re.compile(r"\b(?:(ir|cr)[- ]?[1-7]|f[- ]?(2[ab]|[34]))\b", re.I)


def family_line(category_cell: str | None) -> str | None:
    """The family category a sheet's category cell opens with ("IR-1: Spouse of a U.S. Citizen", "F2A"), or None."""
    m = _LINE_START.match(category_cell or "")
    return ("IR" if m[1] else f"F{m[2].upper()}") if m else None


def family_line_in_words(text: str | None) -> str | None:
    """The family category a post names in its own words, only when it names exactly one. F1 isn't read
    from words: it's far more often the student visa."""
    found = {"IR" if m[1] else f"F{m[2].upper()}" for m in _LINE_IN_WORDS.finditer(text or "")}
    return found.pop() if len(found) == 1 else None


def outcomes_for(field: str) -> tuple[str, ...]:
    return CONSULAR_OUTCOMES if field == "consular_outcome" else DECISIONS


def progress(field: str, v: str) -> int:
    """How far along a decision is: a later one replaces an earlier one. Each field has its own words."""
    return (CONSULAR_PROGRESS if field == "consular_outcome" else DECISION_PROGRESS).get(v, 2)
# Our own reviewed sources first, then the sheets, then the trackers and chats. The first member founds a case's id.
# Facebook groups' posts are typed in by hand, so they rank after Reddit and before Telegram's parsed
# posts; never as a sheet, which any name not listed here is. WhatsApp's exported chats are parsed like Telegram's,
# and rank just after them, and Discord's channel posts, parsed the same way, after those.
SOURCE_RANK = {"timeline": 0, "consular-report": 1, "app": 2, "after-card": 3, "visastats": 30, "reddit": 40, "facebook": 45,
               "telegram": 50, "whatsapp": 55, "discord": 57}
SHEET_RANK = 20  # any other source name is a community sheet's key
# Countries with their own line in the Visa Bulletin: never "rest of world".
OWN_LINE = {"india", "china", "mexico", "philippines", "el salvador", "guatemala", "honduras"}
REST_OF_WORLD = {"row", "rest of world", "all chargeability", "all chargeability areas"}

DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MONTH_RE = re.compile(r"^\d{4}-\d{2}$")
SOURCE_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
MATCH_DATES = 3
LIKELY_DATES = 2


def on_the_road(r: dict) -> bool:
    """Whether a record holds any date or decision of a green card case, rather than only papers beside one."""
    return any(r.get(f) for f in DATE_FIELDS + DECISION_FIELDS if f not in PAPER_DATES)


# The sources whose records are read from posts people wrote.
POSTED_SOURCES = frozenset({"reddit", "facebook", "telegram", "whatsapp", "discord"})


def lone_step(case: dict, posted: set[tuple[str, str]]) -> bool:
    """Whether a merged case is one step read from posts alone: no second date and no decision from any of them.
    `posted`: the (source, key) of every record read from a post."""
    if not all((m["source"], m["key"]) in posted for m in case["sources"]):
        return False
    values = case["figures"]
    dated = sum(1 for f in MATCH_FIELDS if values.get(f))
    # An account update is a second dated fact beside a step ("filed in May, silent update in November").
    if dated and case.get("updated"):
        dated += 1
    return dated < 2 and not any(values.get(f) for f in DECISION_FIELDS)


def rank(source: str) -> int:
    return SOURCE_RANK.get(source, SHEET_RANK)


KNOWN_FIELDS = frozenset((*FIELDS, *FIGURE_FIELDS, *META_FIELDS, *LIST_FIELDS))
DATED_FIELDS = frozenset((*DATE_FIELDS, *STATUS_FORM_DATES, *OTHER_FORM_DATES))
#: Every field that takes one of a few words, with them.
ALLOWED: dict[str, Collection] = {
    "held_status": HELD_STATUSES, "held_rfe": ("yes", "no"),
    "i140_noid_end": NOID_ENDS, "i485_noid_end": NOID_ENDS, "i140_rfe": I140_RFE,
    **{f: outcomes_for(f) for f in DECISION_FIELDS}, **{f: PREMIUMS for f in PREMIUM_FIELDS},
    "h4_ead_route": H4_EAD_ROUTES, "i539_kind": I539_KINDS,
    **{f: EAD_ROUNDS for f in (*STATUS_ROUNDS, "i821_round", "i821d_round", "ead_round", "h4_ead_round")},
    **STEP_NOTES, "hold_reason": HOLD_REASONS, "family_line": FAMILY_LINES, "basis": BASES,
    # The build stores it as 1 or 0, so anything else would stop the whole build, every source with it.
    "visa_available": (True, False),
}


def _check_updates(v) -> None:
    if not isinstance(v, list):
        raise ValueError(f"updates must be a list, got {type(v).__name__}")
    for u in v:
        form, code = u.get("form"), u.get("code")
        if set(u) - {"on", "form", "code"} or not DAY_RE.match(str(u.get("on"))) or form not in (None, *UPDATE_FORMS) \
                or code is not None and not UPDATE_CODE.fullmatch(str(code)):
            raise ValueError("updates must each hold a day, a form or none, and a code or none")
        dt.date.fromisoformat(u["on"])


def union_updates(updates: list[dict]) -> list[dict]:
    """Updates from one or many posts as one list: each day, form and code once, a silent one dropped beside a code of
    that day and form, a form that's unsaid dropped beside the same one that names it."""
    seen = {(u["on"], u.get("form"), u.get("code")) for u in updates}
    out = []
    for on, form, code in sorted(seen, key=lambda k: (k[0], k[1] or "", k[2] or "")):
        if code is None and any(d == on and c and (f == form or form is None) for d, f, c in seen):
            continue
        if form is None and any(d == on and c == code and f for d, f, c in seen):
            continue
        out.append({"on": on, "form": form, "code": code})
    return out


def person_order(records: list[dict]) -> dict[tuple[str, str], list[dict]]:
    """Each (source, person)'s records, oldest first: the first one's key is the person's in the merge."""
    groups: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in records:
        if r.get("person"):
            groups[(r["source"], r["person"])].append(r)
    return {k: sorted(rs, key=lambda r: (r.get("as_of") or "", r["key"])) for k, rs in groups.items()}


def check_record(r: dict) -> None:
    """Refuse a record the merge can't read, rather than guess at it. Each field it holds is checked, never the 200 it
    could hold: the build checks every record twice."""
    if not isinstance(r.get("source"), str) or not SOURCE_RE.match(r["source"]):
        raise ValueError(f"a record needs a source name: {r!r}")
    if not isinstance(r.get("key"), str) or not r["key"]:
        raise ValueError(f"a record needs its key in its source: {r!r}")
    unknown = r.keys() - KNOWN_FIELDS
    if unknown:
        raise ValueError(f"fields the merge doesn't know: {sorted(unknown)}")
    for f, v in r.items():
        if v is None:
            continue
        if f in DATED_FIELDS:
            if not (isinstance(v, str) and (DAY_RE.match(v) or MONTH_RE.match(v))):
                raise ValueError(f"{f} must be YYYY-MM-DD or YYYY-MM, got {v!r}")
            if DAY_RE.match(v):
                dt.date.fromisoformat(v)  # a 31st of February raises
        elif f == "updates":
            _check_updates(v)
        elif f in ALLOWED and v not in ALLOWED[f]:
            raise ValueError(f"{f} must be one of {ALLOWED[f]}, got {v!r}")
    told = r.get("interview_told")
    if told is not None and not (isinstance(told, str) and DAY_RE.match(told)):
        raise ValueError(f"interview_told must be YYYY-MM-DD, got {told!r}")
    if told:
        dt.date.fromisoformat(told)
    if r.get("consulate") is not None and not (isinstance(r["consulate"], str) and PLACE_RE.match(r["consulate"])):
        raise ValueError(f"consulate must be its page's address segment, got {r['consulate']!r}")
    if r.get("priority_given") is not None and not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", str(r["priority_given"])):
        raise ValueError("priority_given must be a month, YYYY-MM")
    if r.get("tps_country") is not None and not re.fullmatch(r"[A-Z]{2}", str(r["tps_country"])):
        raise ValueError("tps_country must be a two-letter country code")


def _day(v: str) -> dt.date:
    return dt.date.fromisoformat(v)


def dates_agree(a: str, b: str) -> bool:
    """Two values of one date field agree: days within one day, a month with any day in it, a month with itself."""
    if DAY_RE.match(a) and DAY_RE.match(b):
        return abs((_day(a) - _day(b)).days) <= 1
    return a[:7] == b[:7]


def _family(category: str) -> str:
    c = category.upper().replace(" ", "").replace("-", "")
    m = re.match(r"^(EB\d)", c)
    return m[1] if m else c


def _norm_category(category: str) -> str:
    return category.upper().replace(" ", "").replace("-", "")


def categories_agree(a: str, b: str) -> bool:
    """Equal, or one is the other's family (EB-2 and EB-2 NIW). EB-1A and EB-1B are two categories."""
    x, y = _norm_category(a), _norm_category(b)
    if x == y:
        return True
    return _family(x) == _family(y) and (x == _family(x) or y == _family(y))


def _country(v: str) -> str:
    return v.strip().lower()


def countries_agree(a: str, b: str) -> bool:
    x, y = _country(a), _country(b)
    if x == y:
        return True
    if x in REST_OF_WORLD:
        return y not in OWN_LINE
    if y in REST_OF_WORLD:
        return x not in OWN_LINE
    return False


def _agree(field: str, a, b) -> bool:
    if field in DATE_FIELDS:
        return dates_agree(a, b)
    if field == "category":
        return categories_agree(a, b)
    if field == "chargeability":
        return countries_agree(a, b)
    if field in DECISION_FIELDS:
        return a == b or progress(field, a) < 2 or progress(field, b) < 2
    return str(a).strip().upper() == str(b).strip().upper()


def contradicts(a: dict, b: dict) -> bool:
    """Any field both hold, with values that can't both be true."""
    for f in (*MATCH_FIELDS, *IDENTITY_FIELDS, *DECISION_FIELDS, "form_code", "form_class"):
        if a.get(f) is not None and b.get(f) is not None and not _agree(f, a[f], b[f]):
            return True
    return False


def agreeing_dates(a: dict, b: dict) -> int:
    """How many distinct days the two agree on: months never count, and a day in two columns counts once."""
    days: list[dt.date] = []
    for f in MATCH_FIELDS:
        x, y = a.get(f), b.get(f)
        if x is None or y is None or not (DAY_RE.match(x) and DAY_RE.match(y)) or not dates_agree(x, y):
            continue
        d = _day(x)
        if all(abs((d - e).days) > 1 for e in days):
            days.append(d)
    return len(days)


def adds_to(r: dict, case: dict) -> bool:
    """The record holds something the case doesn't: a field the case lacks, a day where it has a month, a decision."""
    for f in FIELDS:
        v = r.get(f)
        if v is None or (f in DECISION_FIELDS and v == "pending") or f == "basis":  # basis is never shown
            continue
        have = case.get(f)
        if have is None:
            return True
        if f in DATE_FIELDS and DAY_RE.match(v) and MONTH_RE.match(have):
            return True
        if f == "category" and _family(_norm_category(v)) == _norm_category(have) != _norm_category(v):
            return True
        if f == "chargeability" and _country(have) in REST_OF_WORLD and _country(v) not in REST_OF_WORLD:
            return True
        if f in DECISION_FIELDS and progress(f, v) > progress(f, have):
            return True
        if f in PREMIUM_FIELDS and PREMIUM_DETAIL[v] > PREMIUM_DETAIL.get(have, 0):
            return True
        if f == "i140_rfe" and I140_RFE_DETAIL[v] > I140_RFE_DETAIL.get(have, 0):
            return True
    return False


def fold_people(records: list[dict]) -> list[dict]:
    """One record per person per source: the newer record wins each field, and a changed value is noted."""
    out = [{**r, "conflicts": []} for r in records if not r.get("person")]
    for rs in person_order(records).values():
        folded: dict = {**rs[0], "conflicts": []}
        for r in rs[1:]:
            for f in FIELDS:
                v = r.get(f)
                if v is None:
                    continue
                old = folded.get(f)
                if f in DATE_FIELDS and old is not None and MONTH_RE.match(v) and old.startswith(v):
                    continue  # a later post naming only the month adds nothing: the day already held stands
                if old is not None and old != v and not (f in DECISION_FIELDS and progress(f, old) < progress(f, v)):
                    if not (f in DATE_FIELDS and MONTH_RE.match(old) and v.startswith(old)):
                        folded["conflicts"].append({"field": f, "values": [old, v]})
                folded[f] = v
            folded["as_of"] = r.get("as_of") or folded.get("as_of")
            folded["checked"] = folded.get("checked") or r.get("checked")
        if listed := [u for r in rs for u in r.get("updates") or []]:
            folded["updates"] = union_updates(listed)
        folded["key"] = rs[0]["key"]  # the first record's key: the case keeps its id as the person posts again
        out.append(folded)
    return out


def _better(f: str, cur, cur_m: dict | None, v, m: dict) -> bool:
    """Whether member m's value v should replace the value shown so far (cur, from member cur_m)."""
    if cur is None:
        return True
    if f in DECISION_FIELDS:
        return progress(f, v) > progress(f, cur)
    if f in PREMIUM_FIELDS:
        return PREMIUM_DETAIL[v] > PREMIUM_DETAIL.get(cur, 0)
    if f == "i140_rfe":
        return I140_RFE_DETAIL[v] > I140_RFE_DETAIL.get(cur, 0)
    if f in DATE_FIELDS and MONTH_RE.match(cur) and DAY_RE.match(v):
        return True
    if f in DATE_FIELDS and DAY_RE.match(cur) and MONTH_RE.match(v):
        return False
    if f == "category":
        return _norm_category(cur) == _family(_norm_category(v)) != _norm_category(v)
    if f == "chargeability":
        return _country(cur) in REST_OF_WORLD and _country(v) not in REST_OF_WORLD
    return bool(m.get("checked")) and not (cur_m or {}).get("checked")


def _combine(members: list[dict], everyone: bool = False) -> dict:
    """The case's values: every field from its best member. A member that doesn't show adds nothing shown, except to
    the anonymous figures (`everyone`), which count a private timeline as its form promises and alone read FIGURE_FIELDS."""
    shown = members if everyone else [m for m in members if m.get("shows", True)]
    out: dict = {}
    by: dict[str, dict] = {}
    for m in sorted(shown, key=lambda m: (rank(m["source"]), m["key"])):
        for f in (*FIELDS, *FIGURE_FIELDS) if everyone else FIELDS:
            v = m.get(f)
            if v is None:
                continue
            if f == "priority_note" and out.get("priority_date"):
                continue
            if _better(f, out.get(f), by.get(f), v, m):
                out[f] = v
                by[f] = m
    return out


def _evidence(members: list[dict]) -> dict:
    """Every value any member holds, shown or not, for matching: a private timeline still stops a repeat."""
    out: dict = {}
    for m in sorted(members, key=lambda m: (rank(m["source"]), m["key"])):
        for f in (*FIELDS, *POST_FORM_FIELDS):
            if m.get(f) is not None and _better(f, out.get(f), None, m[f], m):
                out[f] = m[f]
    return out


def _days_held(r: dict) -> list[tuple[str, str]]:
    """Each date field a record holds as a day, with that day."""
    return [(f, r[f]) for f in MATCH_FIELDS if r.get(f) and DAY_RE.match(r[f])]


def _near(days: list[tuple[str, str]], index: dict[tuple[str, str], set[int]]) -> list[int]:
    """The cases that could agree with a record on LIKELY_DATES days: those holding that many of its fields within a
    day of its own. Agreeing dates are counted field by field, so any other case falls short, and comparing each of
    them in full (21 million pairs for 44,000 records) was nine tenths of the build."""
    fields: Counter[int] = Counter()
    for f, v in days:
        d = _day(v)
        held: set[int] = set()
        for k in (-1, 0, 1):
            held |= index.get((f, str(d + dt.timedelta(days=k))), set())
        fields.update(held)
    return sorted(i for i, n in fields.items() if n >= LIKELY_DATES)


def merge(records: list[dict]) -> list[dict]:
    """Cases from reported records. Each case: its values, `sources` (each with `likely`), `checked`, `shows`,
    `conflicts` (corrections inside one person's records), `possible_dupes` (ids) and `adds_nothing`."""
    seen_keys: set[tuple[str, str]] = set()
    for r in records:
        check_record(r)
        if (r["source"], r["key"]) in seen_keys:
            raise ValueError(f"two records with the key {r['source']}:{r['key']}")
        seen_keys.add((r["source"], r["key"]))
    folded = sorted(fold_people(records), key=lambda r: (rank(r["source"]), r["source"], r["key"]))

    clusters: list[dict] = []  # {"id", "members", "evidence"}
    by_day: dict[tuple[str, str], set[int]] = defaultdict(set)

    def candidates(r: dict) -> list[tuple[int, int]]:
        out = []
        for i in _near(_days_held(r), by_day):
            c = clusters[i]
            if any(m["source"] == r["source"] for m in c["members"]) or contradicts(r, c["evidence"]):
                continue
            n = agreeing_dates(r, c["evidence"])
            if n >= LIKELY_DATES:
                out.append((i, n))
        return out

    def place(r: dict, i: int | None, likely: bool) -> None:
        if i is None:
            clusters.append({"id": f"{r['source']}:{r['key']}", "members": [], "evidence": {}})
            i = len(clusters) - 1
        c = clusters[i]
        c["members"].append({**r, "likely": likely})
        c["evidence"] = _evidence(c["members"])
        for k in _days_held(c["evidence"]):
            by_day[k].add(i)

    for r in folded:
        cands = candidates(r)
        best = max((n for _, n in cands), default=0)
        top = [i for i, n in cands if n == best]
        if best >= MATCH_DATES and len(top) == 1:
            place(r, top[0], likely=False)
        elif len(cands) == 1 and not adds_to(r, clusters[cands[0][0]]["evidence"]):
            place(r, cands[0][0], likely=True)
        else:
            place(r, None, likely=False)

    cases = []
    for i, c in enumerate(clusters):
        shown = _combine(c["members"])
        # The id names the first member that shows, so a private timeline's own key never reaches a page.
        first = next((m for m in c["members"] if m.get("shows", True)), c["members"][0])
        cases.append({
            "id": f"{first['source']}:{first['key']}",
            **{f: shown.get(f) for f in FIELDS},
            "sources": [{"source": m["source"], "key": m["key"], "likely": m["likely"], "shows": m.get("shows", True)}
                        for m in c["members"]],
            # What the anonymous figures count (scripts/lib_reported_summary.py): every member, a private one too.
            "figures": {**_combine(c["members"], everyone=True),
                        "as_of": max((m["as_of"] for m in c["members"] if m.get("as_of")), default=None),
                        # Which sources, never which records: the interviews since the pause count a report sent
                        # on this site from the report itself.
                        "sources": sorted({m["source"] for m in c["members"]})},
            "checked": any(m.get("checked") and m.get("shows", True) for m in c["members"]),
            **({"updated": True} if any(m.get("updates") for m in c["members"]) else {}),
            "shows": any(m.get("shows", True) for m in c["members"]),
            "conflicts": [x for m in c["members"] for x in m.get("conflicts", [])],
            # The newest "as of" a shown member gives: when the case was last brought up to date.
            "as_of": max((m["as_of"] for m in c["members"] if m.get("as_of") and m.get("shows", True)), default=None),
            "possible_dupes": [],
            "adds_nothing": False,
            "_evidence": c["evidence"],
            "_sources": {m["source"] for m in c["members"]},
            "_i": i,
        })

    # Possible repeats: two cases that agree on two dates, contradict on nothing and share no source. Two rows of one
    # source are linked only on three dates (batch-mates and spouses share two, often three), and count once only
    # when every value matches: the same entry made twice.
    index: dict[tuple[str, str], set[int]] = defaultdict(set)
    for c in cases:
        for k in _days_held(c["_evidence"]):
            index[k].add(c["_i"])
    for c in cases:
        for j in _near(_days_held(c["_evidence"]), index):
            if j == c["_i"]:
                continue
            o = cases[j]
            if contradicts(c["_evidence"], o["_evidence"]):
                continue
            if c["_sources"] & o["_sources"]:
                if agreeing_dates(c["_evidence"], o["_evidence"]) >= MATCH_DATES:
                    c["possible_dupes"].append(o["id"])
                    # By everything each holds: two private cases both show nothing, so their shown values always match.
                    if all(c.get(f) == o.get(f) and c["figures"].get(f) == o["figures"].get(f) for f in FIELDS) and c["id"] > o["id"]:
                        c["adds_nothing"] = True
                continue
            if agreeing_dates(c["_evidence"], o["_evidence"]) >= LIKELY_DATES:
                c["possible_dupes"].append(o["id"])
                if not adds_to(c["_evidence"], o["_evidence"]):
                    c["adds_nothing"] = True
    # Cases that are only each other's repeats (every one of them adds nothing to the others) still count once:
    # the first of them by id counts. A case held by one that adds something stays uncounted.
    by_id = {c["id"]: c for c in cases}
    marked = {c["id"] for c in cases if c["adds_nothing"]}
    for c in cases:
        if c["id"] in marked and all(d in marked for d in c["possible_dupes"]) and c["id"] == min([c["id"], *c["possible_dupes"]]):
            by_id[c["id"]]["adds_nothing"] = False
    for c in cases:
        c["possible_dupes"].sort()
        for k in ("_evidence", "_sources", "_i"):
            del c[k]
    return sorted(cases, key=lambda c: c["id"])


def count_people(cases: list[dict]) -> int:
    """How many people the shown cases are: a case that adds nothing to a possible repeat isn't counted again."""
    return sum(1 for c in cases if c["shows"] and not c["adds_nothing"])

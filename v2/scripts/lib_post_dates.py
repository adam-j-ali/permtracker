"""Read the dates a person gives about their own case in a chat post, and never guess one.

People in the PERM and green card chats post their own updates, often in a template ("Filing: 09/23/2022 State: TX
Status: Approved Approval date: 8/18/23"), sometimes in a sentence ("my perm is certified today, pd is 01/06/2023").
`read_post` turns one post into the merge's fields (scripts/lib_reported_cases.py), or None.

A date counts only when a label sits right before it ("Filing:", "I-140 approved", "RD", "Bio"), the nearest label
winning. What makes a post unreadable, so it gives nothing rather than a wrong date:

- someone else's case (a friend's, a colleague's), or two values for one step (a roundup of other people's cases),
  apart from one form's filing and its receipt up to 14 days apart, which are one filing (`_one_filing`);
- a filing day with no year (an approval day without one takes the post's year when that's within 120 days);
- a day that reads both ways (05/06) in a chat with no settled order, unless another date in the post settles it;
- a date after the post was written (an interview or biometrics appointment may be up to 180 days ahead);
- steps out of order (decided before filed), which means something was misread;
- in a chat about several forms, a bare "filed" or "approved" that doesn't name which form.

A label must sit right against its date ("Approval date: 07/18", "pd is 01/06/2023", "approved in July 2024"); one
with other words between ("waiting for approval ( FD May 3rd") labels nothing. Some people write a timeline date first
("Oct 2022 - Perm filed, Oct 2023 - Perm approved"): a post where more dates carry a step right after them than right
before them is read that way, each date taking the step that follows it. A post must give a date, and either a
decision or a second date: one filing day alone says nothing happened. A post giving one date counts only when it's the
poster's own update ("my perm ...", or a template's "Status: Approved"), asks nothing, and supposes nothing.

Each dated line is read on its own: a label on the line above never reaches a date on a line of its own ("04/23/2026
I-130 approved" then "05/09/2026 BG check update" gives the BG check no approval), except a label alone on its line
("Approval date:" then the date). Events the merge has no field for (a background check, a silent update, FTA0, an
H008 history code, another form's step such as the I-130's) take their date and give nothing. "Interview scheduled" is
the day USCIS scheduled it, an interview day only when it's still ahead of the post. A timeline written in order with
a year typed one behind ("Interviewed 12/08/2025" after a 2026 filing) is read in order only when that's the one
reading that is, the slipped dates are fewer than the rest, and none lands after the post (`_year_slip`).

Which kind of case a post is about comes from its own words, never another petition it mentions ("biometrics waived,
given for a pending EB-2 I-485"; `without_other_cases`, `post_basis`).
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

MONTHS = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10,
          "nov": 11, "dec": 12}
MON = (r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?"
       r"|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?")
DATE_RE = re.compile(
    r"(?<![\w/.])(?<!\d-)(?:"
    r"(?P<iso>(?P<iy>20\d{2})(?P<isep>[-./])(?P<im>\d{1,2})(?P=isep)(?P<id>\d{1,2}))"
    r"|(?P<ym>(?P<ymy>20\d{2})[./](?P<ymm>0[1-9]|1[0-2])(?![./]\d))"
    r"|(?P<my>(?P<mym>\d{1,2})[/.-](?P<myy>20\d{2}))"
    r"|(?P<num>(?P<a>\d{1,2})[/.-](?P<b>\d{1,2})(?:[/.-](?P<y>\d{4}|\d{2}))?)"
    rf"|(?P<mdy>(?P<mn>{MON}),?\s+(?P<md>\d{{1,2}})(?P<msuf>st|nd|rd|th)?(?!\d)(?:,?\s+(?P<mdyy>20\d{{2}}))?)"
    rf"|(?P<dmy>(?P<dd>\d{{1,2}})(?:st|nd|rd|th)?[\s-]+(?:of\s+)?(?P<dmn>{MON})(?:[,\s-]+(?P<dmyy>20\d{{2}}))?)"
    rf"|(?P<mony>(?P<monm>{MON})\s+(?P<monyy>20\d{{2}}))"
    r")(?![\w/])",
    re.I,
)

# Labels, the more specific first: at one spot the first that fits wins, and the nearest label before a date is its.
_ON = r"(?:\s*(?:date|on))?"
_FILED = r"(?:\s*(?:was|were|got))?\s*(?:filed|filing|applied|application|submitted|receipt|rd)"
_APPROVED = r"(?:\s*(?:was|got|is))?\s*approv\w*"
_IN_HAND = r"(?:\s*(?:was|got))?\s*(?:received|delivered|arrived)"
_221G = r"221\s*\(?g\b\)?"
_PAPERS = r"(?:(?:requested|additional|missing)\s*)?(?:documents?|docs?|papers?|paperwork)"
_SENT = r"(?:sent|submitted|uploaded|emailed|mailed|dropped\s*off)"
_RFE = r"(?:rfe|request\s+for\s+evidence)"
_RFE_ISSUED = (_RFE + r"(?:\s*(?:was\s+)?(?:issued|received|sent))?(?:\s*(?:for|on)\s+(?:my\s+|the\s+)?(?:i[- ]?)?(?:140|485|130|129)\b)?"
               r"(?:\s*(?:date|on))?")
_RFE_ANSWERED = (r"(?:" + _RFE + r"\s*(?:response|responded|answered|replied)(?:\s*(?:received|submitted|sent))?"
                 r"|(?:responded|replied|answered)\s+(?:to\s+)?(?:the\s+|my\s+|an?\s+)?(?:medical\s+)?" + _RFE + r")(?:\s*(?:date|on))?")
# A student's work permits: OPT, and the STEM OPT extension that follows it, each never the other's.
_OPT = r"(?:(?:post|pre)[- ]?completion\s*|initial\s*)?opt(?:\s*(?:ead|i-?765))?"
_STEM = r"stem\s*(?:opt)?(?:\s*(?:extension|ext|ead|i-?765))*"
# "I-539 COS B-2 to F-1 filed": the words between the form and its step.
_I539 = r"(?:i[- ]?)?539(?:[\s()/>:-]*(?:cos|change\s*of\s*status|extension|ext|to|from|for|[bfhjlm]-?[124]))*[\s():-]*"
_NOID = r"(?:noid|notice\s+of\s+intent\s+to\s+deny)(?:\s*(?:was\s+)?(?:issued|received|sent|dated))?" + _ON
_EAD_FORM = r"(?:ead|(?:i[- ]?)?765)"


def _rfe_pair(field: str, form: str) -> tuple[tuple[str, str], tuple[str, str]]:
    """The labels of one form's evidence request named by its form, the answer first."""
    return ((f"{field}_rfe_answered", form + r"\s*" + _RFE_ANSWERED), (f"{field}_rfe_issued", form + r"\s*" + _RFE_ISSUED))


LABELS = (
    *_rfe_pair("i765", _EAD_FORM),
    *_rfe_pair("n400", r"n[- ]?400"),
    _rfe_pair("i751", r"(?:i[- ]?)?751")[1],
    ("i140_noid_issued", r"(?:i[- ]?)?140\s*" + _NOID),
    ("i485_noid_issued", r"(?:(?:i[- ]?)?485|aos)\s*" + _NOID),
    # "Card was produced": the card made, beside the day it came in the mail.
    ("i485j_approved", r"supplement-j" + _APPROVED + _ON),
    ("i485j_filed", r"supplement-j(?:\s*(?:was|got))?\s*(?:filed|filing|submitted|sent|receipt|received|rd)" + _ON),
    ("stem_card", _STEM + r"(?:\s*card" + _IN_HAND + r"|(?<=ead)" + _IN_HAND + ")" + _ON),
    ("stem_approved", _STEM + _APPROVED + _ON),
    ("stem_filed", _STEM + _FILED + _ON),
    ("opt_card", _OPT + r"(?:\s*card" + _IN_HAND + r"|(?<=ead)" + _IN_HAND + ")" + _ON),
    ("opt_approved", _OPT + _APPROVED + _ON),
    ("opt_filed", _OPT + _FILED + _ON),
    ("i539_approved", _I539 + r"approv\w*" + _ON),
    ("i539_filed", _I539 + r"(?:was\s*)?(?:filed|filing|submitted|receipt|received|rd)" + _ON),
    # DOL's request for information on a PERM, and the day it was answered.
    ("perm_rfi_answered", r"rfi\s*(?:response|responded|answered|replied)(?:\s*(?:received|submitted|sent))?" + _ON),
    ("perm_rfi", r"rfi(?:\s*(?:was\s*)?(?:issued|received|sent))?" + _ON),
    ("pwd_filed", r"pwd\s*(?:(?:was|got|has\s+been)\s*)?(?:fil+ed|filing|submitted|submission|sent|applied)(?:\s*(?:date|on))?"),
    ("pwd_issued", r"pwd\s*(?:(?:was|got|has\s+been)\s*)?(?:issued|received|approved|determin\w*|came\s*out)(?:\s*(?:date|on))?"),
    # "RFE response received" is the answer's day as one label, so its "received" is never read as a receipt. An
    # evidence request named with no form is the one form's the post names (`_named_step`), or nobody's.
    ("i485_rfe_answered", r"(?:(?:i[- ]?)?485|aos)\s*" + _RFE_ANSWERED),
    ("i485_rfe_issued", r"(?:(?:i[- ]?)?485|aos)\s*" + _RFE_ISSUED),
    ("i130_rfe_answered", r"(?:i[- ]?)?130\s*" + _RFE_ANSWERED),
    ("i130_rfe_issued", r"(?:i[- ]?)?130\s*" + _RFE_ISSUED),
    ("i140_rfe_answered", r"(?:(?:i[- ]?)?140\s*)?" + _RFE_ANSWERED),
    ("i140_rfe_issued", r"(?:i[- ]?)?140\s*" + _RFE_ISSUED),
    ("i140_receipt", r"(?:i[- ]?)?140\s*(?:filed|filing|receipt|received|rd|submitted|rcvd)(?:\s*(?:date|on))?"),
    ("i140_decided", r"(?:i[- ]?)?140\s*(?:approv\w*|appr)(?:\s*(?:notice|received))?(?:\s*(?:date|on))?"),
    # A family-based case's petition (Dec 14 2026: family cases are in scope, and "I-130 approved" read as nothing).
    ("i130_receipt", r"(?:i[- ]?)?130\s*(?:filed|filing|receipt|received|rd|submitted|rcvd)(?:\s*(?:date|on))?"),
    ("i130_decided", r"(?:i[- ]?)?130\s*:?\s*(?:approv\w*|appr)(?:\s*(?:notice|received))?(?:\s*(?:date|on))?"),
    # The H-1B petition (an I-129): its evidence request first, so "RFE response" is never its filing. A transfer, an
    # extension or an amendment is an H-1B petition too.
    ("h1b_rfe_answered", r"h-?1b?\s*rfe\s*(?:response|responded|answered|replied)(?:\s*(?:received|submitted|sent))?"
                         r"(?:\s*(?:date|on))?"),
    ("h1b_rfe_issued", r"h-?1b?\s*rfe(?:\s*(?:issued|received))?(?:\s*(?:date|on))?"),
    ("rfe_issued", _RFE_ISSUED),
    ("h1b_filed", r"h-?1b?\s*(?:(?:transfer|extension|amendment|cap)\s*)?(?:petition\s*)?"
                  r"(?:filed|filing|receipt|received|rd|submitted)(?:\s*(?:date|on))?"),
    ("h1b_decided", r"h-?1b?\s*(?:(?:transfer|extension|amendment|cap)\s*)?(?:petition\s*)?approv\w*"
                    r"(?:\s*(?:notice|received))?(?:\s*(?:date|on))?"),
    ("i485_receipt", r"(?:(?:i[- ]?)?485|aos)\s*(?:filed|filing|receipt|received|rd|submitted|rcvd)(?:\s*(?:date|on))?"),
    ("i485_decided", r"(?:(?:i[- ]?)?485|aos|gc|green\s*card)\s*approv\w*(?:\s*(?:notice|received))?(?:\s*(?:date|on))?"),
    # The work permit (I-765) and travel document (I-131) approved, by form number ("I-765: Approval document appeared on").
    ("ead765", r"(?:i[- ]?)?765\s*:?\s*approv\w*(?:\s*(?:notice|document|doc))?(?:\s*(?:appeared\s*on|appeared|date|on))?"),
    ("ap131", r"(?:i[- ]?)?131\s*:?\s*approv\w*(?:\s*(?:notice|document|doc))?(?:\s*(?:appeared\s*on|appeared|date|on))?"),
    ("ead_ap", r"ead\s*(?:/|\+|&|and)\s*ap(?:\s*combo)?(?:\s*card)?(?:\s*(?:approv\w*|received))?(?:\s*(?:date|on))?"),
    ("ead", r"ead(?:\s*card)?(?:\s*(?:approv\w*|received))?(?:\s*(?:date|on))?"),
    ("ap", r"(?:ap|advance\s*parole)\s*(?:approv\w*|received)(?:\s*(?:date|on))?"),
    # Biometrics waived or reused from another case is a state, never an appointment day.
    ("biometrics", r"bio(?:metrics?|s)?(?!\s*(?:was\s+|were\s+|is\s+|are\s+|has\s+been\s+|have\s+been\s+|been\s+|got\s+)?"
                   r"(?:waiv|reus|re-us))(?:\s*(?:appointment|appt))?(?:\s*\(?(?:was\s+|were\s+|got\s+)?(?:done|date|scheduled|completed|attended|taken"
                   r"|originally|rescheduled)\)?)?(?:\s*(?:on|to|for))?"),
    # The office comes between the word and its day, in a few words or a code in brackets: "Transferred to non-local
    # office (LNY): 10/06/2026", "transferred to San Fernando Valley field office - 09/21".
    ("transfer", r"transferr?(?:ed|ing)?(?:\s*to\s*(?:the\s*)?(?:(?:[a-z]{2,}[ \t.-]{1,2}){1,4}(?:office|fo|center)\b(?:\s*\([a-z .,-]{1,29}[a-z](?=\)))?"
                 r"|[a-z]{2,}(?:\s*fo)?))?(?:\s*(?:date|on))?"),
    # The National Visa Center and the consulate: the case opened (its welcome letter or number), documentarily
    # qualified ("DQ"), the interview at the consulate, and the visa issued. Before the I-485's interview labels, so an
    # embassy interview is never the I-485's.
    # After it: a 221(g) hold, the documents it asked for sent, the passport back, the entry (AFTER_INTERVIEW). Papers
    # "submitted" with neither the 221(g) nor the consulate named are the NVC's, and a 221(g) that ended is no hold's day.
    ("event_221g_over", _221G + r"\s*(?:was\s+|got\s+|is\s+)?(?:clear|end|resolv|remov|lift|approv|updat|refus)\w*" + _ON),
    ("consular_documents_sent", _221G + r"\s*(?:" + _PAPERS + r"\s*)?(?:was\s+|were\s+)?" + _SENT + _ON
                                + r"|" + _PAPERS + r"\s*(?:was\s+|were\s+)?" + _SENT
                                + r"\s*(?:to|at)\s*(?:the\s*)?(?:embassy|consulate)" + _ON),
    ("consular_admin_processing", _221G + r"(?:\s*(?:slip|letter|notice|hold))?(?:\s*(?:issued|received|given))?" + _ON),
    ("passport_returned", r"passports?\s*(?:was\s+|were\s+|is\s+)?(?:back|returned|received|delivered|collected|picked\s*up)"
                          r"(?:\s*with\s*(?:the\s*)?visas?)?" + _ON
                          + r"|(?:received|got|collected|picked\s*up)\s*(?:my\s+|our\s+|the\s+)?passports?"
                            r"(?:\s*back)?(?:\s*with\s*(?:the\s*)?visas?)?" + _ON),
    ("us_entry", r"(?:entered|landed\s*in|arrived\s*in|entry\s*(?:to|into))\s*(?:the\s*)?(?:usa?|u\.s\.a?|united\s*states)" + _ON
                 + r"|(?:poe|port\s*of\s*entry)" + _ON),
    ("nvc_case", r"nvc\s*(?:case\s*(?:created|opened|number(?:\s*received)?)|received|receipt)(?:\s*(?:date|on))?"),
    ("nvc_welcome", r"(?:nvc\s*)?welcome\s*(?:letter|email)(?:\s*(?:received|date|on))?"),
    ("nvc_fees_paid", r"(?:(?:nvc|aos\s*(?:and|&|\+|/)\s*iv|iv)\s*)?fees?\s*(?:(?:was|were)\s*)?(?:paid|payment)(?:\s*(?:date|on))?"
                      r"|paid\s*(?:the\s*|my\s*|our\s*)?(?:nvc\s*)?fees?(?:\s*(?:date|on))?"),
    ("ds260_submitted", r"ds-?\s*260(?:\s*(?:was\s*)?(?:submitted|filed|sent|completed))?(?:\s*(?:date|on))?"),
    ("nvc_complete", r"(?:dq(?:'?d)?|documentarily\s*(?:qualified|complete)|nvc\s*(?:dq|complete|completed))"
                     r"(?:\s*(?:date|on))?"),
    ("consular_interview", r"(?:consular|embassy|consulate)\s*interview(?:ed)?(?:\s*(?:date|on))?"
                           r"|interview(?:ed)?\s*at\s*(?:the\s*)?(?:embassy|consulate)(?:\s*(?:date|on))?"),
    ("visa_issued", r"visa\s*(?:issued|approved|printed|stamped|granted)(?:\s*(?:date|on))?"),
    # The day USCIS scheduled the interview, or sent its notice: never the interview itself unless still ahead
    # ("Interview scheduled 11/02/26" then "Dallas interview 12/07/26"). "Scheduled for" names no day here.
    # The account page's own words name it too: "We scheduled an interview for your Form I-485".
    ("interview_notice", r"interview\s*(?:was\s+|has\s+been\s+|got\s+)?(?:scheduled|sched|notice|letter)(?!\s+for\b)"
                         r"(?:\s*(?:date|received|on))?"
                         r"|scheduled\s+an\s+interview(?:\s+for\s+your\s+(?:form\s+)?i-?485)?"),
    # A waived interview is no interview ("06/30 Emma said interview waived", "my interview has been waived").
    ("interview", r"interview(?:ed)?(?!\s*(?:was\s+|is\s+|has\s+been\s+|had\s+been\s+|been\s+|got\s+|gets\s+)?waiv)"
                  r"(?:\s*(?:appointment|appt))?(?:\s*\(?(?:attended|completed|done|rescheduled|originally)\)?)?(?:\s*(?:date|on|to|for))?"),
    ("card", r"(?:gc|green\s*card)\s*(?:card\s*)?(?:(?:(?:was|is|has\s*been)\s*)?(?:being\s*)?(?:produced|ordered)|mailed|delivered|received)"
             r"(?:\s*(?:date|on))?"),
    ("card_made", r"(?:new\s+)?card\s*(?:(?:was|is|has\s+been)\s*)?(?:being\s+)?(?:produced|ordered|mailed)(?:\s*(?:date|on))?"),
    # Events of their own that the merge holds no field for: they take their date, so no other label can, and give
    # nothing. A background check and a silent (timestamp-only) update are never a decision.
    # A receipt notice's paper copy arriving is no step: the receipt has its own day.
    ("event", r"noa\s*-?1\s*(?:physical\s*)?(?:letter|mail|received\s*in)\w*"
              r"|(?:bg|background|name)\s*checks?(?:\s*(?:updates?|updated|done|completed|cleared|initiated|pending))?"
              r"|silent\s*updates?|soft\s*(?:lob|updates?)|(?:case|status)\s*(?:was\s+|has\s+been\s+)?updated"
              r"|fta\s*-?\s*[01]s?|h0\d\ds?"
              # Any other day of a student's work permit: its start, its end, its receipt or its card (which one
              # "OPT received" means can't be told), its refusal.
              r"|(?:stem\s*)?opt(?:\s*ead)?\s*(?:received|start\w*|end\w*|expir\w*|valid\w*|den\w+|card\s*(?:produced|mailed|printed))"),
    ("perm_filed", r"perm\s*(?:filed|filing|submitted|submission|applied)(?:\s*(?:date|on))?"),
    ("perm_decided", r"perm\s*(?:approv\w*|certif\w*)(?:\s*(?:notice|received))?(?:\s*(?:date|on))?"),
    ("perm_audit_answered", r"audit\s*(?:response|responded|answered|replied|reply)(?:\s*(?:was\s*)?(?:received|submitted|sent|filed))?"
                            r"(?:\s*(?:date|on))?|responded\s+to\s+(?:the\s+|our\s+)?audit(?:\s*(?:date|on))?"),
    ("perm_audit_decided", r"audit\s*(?:review\s*)?(?:cleared|decision)(?:\s*(?:date|on))?"),
    ("perm_audit", r"audit(?:ed)?(?:\s*(?:date|received|issued|on))?"),
    ("pd", r"pd|priority\s*date"),
    ("denied", r"not\s*certified|denial(?:\s*date)?|denied(?:\s*(?:date|on))?"),
    ("filed", r"fil(?:l)?ing(?:\s*date)?|fil(?:l)?ed(?:\s*on)?|file\s*date|submitted(?:\s*on)?|receipt(?:\s*date)?|rd"
              r"|fd|application(?:\s*date)?|date\s*of\s*(?:application|filing)|submission(?:\s*date)?|applied(?:\s*on)?"
              r"|noa\s*-?1(?:\s*(?:received|date))?"),
    # "Received": a receipt in an I-485 chat; in a PERM post it's the day the decision came, so it labels nothing there.
    ("received", r"received(?:\s*on)?"),
    ("decided", r"approv\w*(?:\s*(?:notice|received))?(?:\s*(?:date|on))?|certif\w*(?:\s*(?:date|on))?|decision(?:\s*date)?|cert\s*date"),
)
LABEL_RE = re.compile("|".join(rf"\b(?P<{name}>{pat})\b" for name, pat in LABELS), re.I)
WINDOW = 45  # characters before a date that its label may sit in

HEARSAY = re.compile(r"\b(friends?|friend's|colleagues?|co-?workers?|cousins?|someone|somebody|relatives?|dependents?|"
                     r"dependent's|daughter'?s?|sons?|son's|kids?|child(?:ren)?|parents?|mom|mother|dad|father|brother|"
                     r"sister)\b", re.I)
# A dash or colon after a date on its own line: a dash starting the next line is that line's bullet.
DATE_FIRST_SEP = re.compile(r"[ \t]*[-\u2013\u2014:][ \t]*")
LINE_LEAD = re.compile(r"[\s*\-\u2022>#_~]*")  # what may come before a date that starts its line: bullets, bold
STEP_NEAR = 25  # a date-first step starts within this many characters after its separator
FORM_TOKEN = re.compile(r"\b(i[- ]?140|140|i[- ]?485|485|i-?129|ead|ap|gc|green\s*card|h-?1b?|h-?4|extension|visa|perm)\b",
                        re.I)
PERM_DENIED = re.compile(r"\bnot\s+certified\b|\b(?:perm|status)\b[^.!?\n]{0,20}?\b(?:denied|denial)\b", re.I)
PERM_APPROVED = re.compile(r"\bcertified\b|\bperm\b[^.!?\n]{0,20}?\bapproved\b|\bstatus\s*:?\s*approved\b", re.I)
TODAY = re.compile(r"\b(?P<word>certified|approved|denied)\s+(?:today|this\s+morning|just\s+now)\b", re.I)
TODAY_FORM = re.compile(r"\b(perm|i[- ]?140|140|i[- ]?485|485|ead|ap|gc|green\s*card)\b", re.I)
ASKING = re.compile(r"\?|\b(any\s*one|anybody|who)\b", re.I)
SUPPOSING = re.compile(r"\b(assum\w*|suppose\w*|hypothetic\w*|wonder\w*|whether)\b|\bif\s+(?:my|i|we|our|it|the|you)\b"
                       r"|\btrying\s+to\b|\bwill\s+(?:be|get)\s+(?:approved|certified)\b|\bat\s+this\s+pace\b"
                       r"|\bpredict\w*|\bestimat\w*", re.I)
CONDITIONAL = re.compile(r"\b(if|when|once|until|unless)\b", re.I)
OWN = re.compile(r"\b(my|mine|our|i'm|i am|i got|we got|got my|received my|i received)\b|"
                 r"\bstatus\s*[:\-]\s*(?:approved|certified|denied|not\s+certified)\b|"
                 r"^\W*(?:finally\W*)?(?:perm|(?:i[- ]?)?140|(?:i[- ]?)?485|gc|green\s*card)\s+(?:is\s+)?(?:certified|approved|denied)\b",
                 re.I)
# What may sit between a label and its date: punctuation and a word or two like "date", "on", "is" or "in".
_DQ_SINCE = re.compile(r"\b(?:since|from)\b", re.I)
BETWEEN = re.compile(r"^[\s:;=\-\u2013\u2014\uff1a,.()#*]*(?:(?:date|dt|on|is|was|in|of|at|as|notice|notification|received)\b"
                     r"[\s:;=\-\u2013\u2014\uff1a,.()#*]*){0,2}$",
                     re.I)
PREMIUM = re.compile(r"\b(pp|premium)\b", re.I)
# Regular said in words, read before the word premium (Dec 8 2026: "non-premium" holds "premium" and read as premium,
# and regular was never recorded, so no PERM-based report counted as regular).
NOT_PREMIUM = re.compile(r"\bnon[- ]?(?:premium|pp)\b|\b(?:without|no|not)\s+(?:premium|pp)\b|"
                         r"\b(?:regular|normal|standard)\s+(?:processing|(?:i[- ]?)?140)\b", re.I)
# Premium asked for after a regular filing: its own clock, counted from its day when the post gives one.
UPGRADED = re.compile(r"\b(?:upgrad\w*|convert\w*|switch\w*)\b[^.;\n]{0,25}\b(?:premium|pp)\b|"
                      r"\b(?:premium|pp)\s+upgrade\b", re.I)
# Another form named just before "premium": the premium is that form's (an H-1 extension's), not the I-140's.
OTHER_FORM = re.compile(r"\b(?:h[- ]?1b?|h[- ]?4|l[- ]?1|i[- ]?129|i[- ]?765|i[- ]?539|opt|ead|extension|transfer)\b", re.I)
I140_NAMED = re.compile(r"\b(?:i[- ]?)?140\b", re.I)
# A post about the I-140's premium processing alone: premium named, and nothing of the I-485's (the form, adjustment,
# concurrent filing, the card, a work permit, travel document, biometrics, an interview, a field office or a transfer).
# An I-485 has no premium processing, so in an I-485 chat such a post's bare "received" or "approved" isn't the
# I-485's. An NIW or the I-140 named alone doesn't count: I-485 posts name their category and their I-140 all the time.
I140_MARK = re.compile(r"\b(?:pp|premium)\b", re.I)
I485_MARK = re.compile(r"\b(?:i[- ]?)?485\b|\baos\b|adjust\w*\s+(?:of\s+)?status|concurrent|green\s*card|\bgc\b|"
                       r"\bead\b|advance\s+parole|\bap\b|biometric|\bbio\b|interview|fingerprint|\bfo\b|"
                       r"field\s+office|transferr?\w*", re.I)


def _i140_only(t: str) -> bool:
    return bool(I140_MARK.search(t)) and not I485_MARK.search(t)



def _premium(t: str) -> str | None:
    """The I-140's premium as the post says it: 'after filing' (upgraded), 'none' (regular said in words), 'yes', or
    None when it doesn't say, or the premium named is another form's."""
    if UPGRADED.search(t):
        return "after filing"
    if NOT_PREMIUM.search(t):
        return "none"
    for m in PREMIUM.finditer(t):
        before = t[max(0, m.start() - 35):m.start()]
        if OTHER_FORM.search(before) and not I140_NAMED.search(before):
            continue
        return "yes"
    return None
H1B_NAMED = re.compile(r"\b(?:h[- ]?1b?|i[- ]?129)\b", re.I)
# Premium processing's own clock for an H-1B: USCIS acts within 15 business days.
PREMIUM_CLOCK = re.compile(r"\b15\s*(?:business|working)\s*days?\b", re.I)


def _h1b_premium(t: str) -> str | None:
    """The H-1B petition's premium as the post says it: 'after filing' (upgraded), 'none' (regular said in words), 'yes'
    (premium, or premium's 15-business-day clock), or None when it doesn't say. In a post that also names an I-140, only
    words with the H-1B named just before them count: the rest may be the I-140's."""
    i140 = bool(I140_NAMED.search(t))

    def mine(m: re.Match) -> bool:
        return bool(H1B_NAMED.search(t[max(0, m.start() - 35):m.start()])) if i140 else True

    if any(mine(m) for m in UPGRADED.finditer(t)):
        return "after filing"
    if any(mine(m) for m in NOT_PREMIUM.finditer(t)):
        return "none"
    if any(mine(m) for m in PREMIUM_CLOCK.finditer(t)) or any(mine(m) for m in PREMIUM.finditer(t)):
        return "yes"
    return None


_PREMIUM_NO = re.compile(r"\bpremium\b[^:\n]{0,20}:\s*no\b", re.I)
# A line that dates the premium step itself ("PP: 5/21", "Premium ... received June 13"), never a "PP" in a title.
_PREMIUM_DAY = re.compile(r"^\W*(?:pp\b|premium\b)|\b(?:pp|premium[^\n:]{0,30})\s*(?::|was received)", re.I)
_IMMIGRANT = re.compile(r"\b(?:i[- ]?)?140\b|\bniw\b|\beb[- ]?[1-3]", re.I)


def _paper_premium(t: str, out: dict) -> tuple[str, str] | None:
    """(the field, what it says) for the premium of an OPT, a STEM OPT, a student's I-539 or an O-1, as the post says
    it: only when it's the one petition the post dates that can have premium, so the word can be nobody else's."""
    dated = {p for p in ("i140", "h1b", "opt", "stem", "i539", "o1") if any(k.startswith(f"{p}_") for k in out)}
    if len(dated) != 1 or not dated <= {"opt", "stem", "i539", "o1"}:
        return None
    if "o1" in dated and _IMMIGRANT.search(t):
        return None  # the premium may be the immigrant petition's
    filed = next((v for k, v in out.items() if k.endswith("_filed") and k.split("_", 1)[0] in dated), "")
    later = any(_from_match(m, "mdy") and len(filed) == 10 and _from_match(m, "mdy")[0][-5:] > filed[-5:]
                for line in t.split("\n") if _PREMIUM_DAY.search(line) for m in DATE_RE.finditer(line))
    said = ("after filing" if UPGRADED.search(t) or later else "none" if NOT_PREMIUM.search(t) or _PREMIUM_NO.search(t) else "yes" if PREMIUM.search(t) else None)
    return (f"{dated.pop()}_premium", said) if said else None


# Which kind of stay an I-539 asked for. Changing to a student's status outranks the one it left ("B-2 to F-1").
_TO_STUDENT = re.compile(r"\b(?:to|cos|status)\b[^.\n]{0,20}\b(?:[fjm]-?1|student)\b", re.I)
_I539_WORDS = (("h4", re.compile(r"\bh-?4\b", re.I)), ("l2", re.compile(r"\bl-?2\b", re.I)),
               ("visitor", re.compile(r"\bb-?[12]\b|\bvisitor|\btourist", re.I)))


def _i539_kind(t: str) -> str | None:
    """'student', 'visitor', 'l2' or 'h4' for the I-539 a post is about, or None when it names none or more than one."""
    if _TO_STUDENT.search(t):
        return "student"
    found = [k for k, p in _I539_WORDS if p.search(t)]
    return found[0] if len(found) == 1 else None


# Biometrics USCIS reused or didn't take, and an interview it waived, in a post's words.
_GONE = r"(?:was\s+|were\s+|is\s+|are\s+|has\s+been\s+|have\s+been\s+|been\s+|got\s+|gets\s+)?"
_BIO_NOTE = re.compile(rf"\b(?:bio(?:metrics?|s)?|fingerprints?)\s*(?:appointment\s*|appt\s*)?(?:[:,-]\s*)?{_GONE}(waiv|re-?us)\w*"
                       r"|\b(waiv|re-?us)ed\s+(?:my\s+|our\s+|the\s+|earlier\s+|old\s+|previous\s+)*(?:bio(?:metrics?|s)?|fingerprints?)\b", re.I)
_INTERVIEW_WAIVED = re.compile(rf"\binterview\s*(?:[:,-]\s*)?{_GONE}waived\b|\bwaived\s+(?:my\s+|our\s+|the\s+)?interview\b", re.I)
_NOT_SO = re.compile(r"\b(?:not|n't|never|no|if|may|might|could|can|hop\w*|wonder\w*|will|would|ask\w*|whether|chance\w*)\b|n't\b|\?", re.I)


def step_notes(text: str) -> dict[str, str]:
    """What a post says about its own case's biometrics and interview when neither was the usual appointment (the
    merge's STEP_NOTES). A line that asks, hopes or denies says nothing, and two answers for one step give none."""
    found: dict[str, set[str]] = {}
    for line in (text or "").splitlines():
        for part in re.split(r"(?<=[.;!?])\s+", line):
            if HEARSAY.search(part) or SUPPOSING.search(part) or _NOT_SO.search(part):
                continue
            for m in _BIO_NOTE.finditer(part):
                found.setdefault("biometrics_how", set()).add("waived" if (m[1] or m[2]).lower() == "waiv" else "reused")
            if _INTERVIEW_WAIVED.search(part):
                found.setdefault("interview_how", set()).add("waived")
    return {f: v.pop() for f, v in found.items() if len(v) == 1}


EB = re.compile(r"\beb[- ]?([123])(?:[- ]?([abc]))?\b|\b(niw)\b", re.I)

# Another case's petition, named in passing: a clause holding one of these words is about that case, never this one
# ("biometrics waived (given for a pending EB-2 I-485)", "old PD from my previous EB-3", "filed an I-130 for my mom").
# A spouse or a child is left out: they're usually the same case's derivatives.
OTHER_CASE = re.compile(r"\b(?:previous|prior|earlier|old|older|former|other|another|second|separate|different|"
                        r"withdrawn|abandoned|past|parallel|an?\s+(?:pending|existing)|parents?|mom|mother|dad|father|"
                        r"brothers?|sisters?|siblings?|friends?|colleagues?|cousins?)\b", re.I)
CLAUSE = re.compile(r"[^,;.!?()\[\]\n]+")
# The petitions that make a case family-based, and words that only suggest it ("marriage" is also an employment case's
# spouse joining as a derivative); and what makes it employment-based.
# The family preference and immediate relative visa classes count too (F2A, F3, IR5: Dec 14 2026, consulate posts are
# read); "F1" isn't one of them here, since it's far more often the student visa.
FAMILY_PETITION = re.compile(r"\b(?:i-?130|k-?1|ir-?[1-5]|cr-?[12]|f-?2[ab]|f-?[34]|family[- ]based|marriage[- ]based|married to a (?:us |u\.s\. )?"
                             r"citizen|spouse of a (?:us |u\.s\. )?citizen)\b", re.I)
FAMILY_WORDS = re.compile(r"\b(?:marriage|fianc[eé]e?)\b", re.I)
EMPLOYMENT_CASE = re.compile(r"\b(?:eb[- ]?[123]\w*|niw|perm|i-?140|employment[- ]based|labou?r cert\w*)\b", re.I)
# An asylum case, and any word of a green card's road. Beside one of those, "asylum" may only be the status someone held.
ASYLUM_CASE = re.compile(r"\basylum\b|\bi?[- ]?589\b", re.I)
GREEN_CARD_ROAD = re.compile(r"\b(?:(?:i[- ]?)?485j?|aos|gc|green[\s-]*cards?|adjust\w*|eb[- ]?[1-5]\w*|pwd|pd|priority\s+date|nvc|ds-?260|"
                             r"h-?1b|nbc)\b", re.I)
# Another form's step: a bare "approved" or "filed" beside one is that form's, never the I-140's or the I-485's.
OTHER_PETITION_FORM = re.compile(r"\bi[- ]?(?:130|129f?|360|526e?|539|751|765|131|601a?)\b|\bsupplement-j\b", re.I)
# The I-485's Supplement J (I-485J, "485 J", "Supp J"): the job offer's own filing, with its own receipt and approval.
# Each way people write it becomes one word before a post is read, so its steps are never the I-485's.
SUPPLEMENT_J = re.compile(r"\b(?:form\s+)?(?:i[- ]?)?485\s*[-–]?\s*(?:j\b|\(\s*j\s*\)|supp?(?:l(?:ement)?)?\.?\s*[-–]?\s*\(?j\b\)?)"
                          r"|\bsupp?(?:l(?:ement)?)?\.?\s*[-–]?\s*\(?j\b\)?", re.I)

NEEDS_YEAR = {"perm_filed", "priority_date", "pwd_filed", "pwd_issued", "i140_receipt", "i485_receipt", "perm_audit",
              "i130_receipt", "h1b_filed", "nvc_case", "nvc_complete",
              "perm_audit_answered", "perm_audit_decided", "opt_filed", "stem_filed", "i539_filed",
              "n400_filed", "i751_filed", "i129f_filed", "o1_filed", "h4_filed", "h4_ead_filed"}
AHEAD_OK = {"interview": 180, "biometrics": 180, "interview_notice": 180, "consular_interview": 180,
            "n400_biometrics": 180, "n400_interview": 180, "n400_oath": 180, "i751_biometrics": 180, "i751_interview": 180}
RECENT_DAYS = 120
ANNOUNCED_WITHIN = 60  # a post giving only a decision day tells news: that day is within two months of the post
IN_ORDER = (("pwd_filed", "pwd_issued"), ("pwd_issued", "perm_filed"), ("perm_filed", "perm_audit"),
            ("perm_audit", "perm_decided"), ("perm_filed", "perm_decided"), ("perm_decided", "i140_receipt"),
            ("i140_receipt", "i140_decided"), ("i485_receipt", "biometrics"), ("i485_receipt", "i485_decided"),
            ("i485_receipt", "transfer"), ("i485_receipt", "interview"),
            ("perm_filed", "perm_rfi"), ("perm_rfi", "perm_rfi_answered"), ("perm_rfi", "perm_decided"),
            ("perm_audit", "perm_audit_answered"), ("perm_audit_answered", "perm_audit_decided"),
            ("i485_receipt", "i485_rfe_issued"), ("i485_rfe_issued", "i485_rfe_answered"),
            ("i485_rfe_answered", "i485_decided"), ("i130_receipt", "i130_rfe_issued"),
            ("i130_rfe_issued", "i130_rfe_answered"), ("i130_rfe_answered", "i130_decided"),
            ("nvc_fees_paid", "nvc_complete"), ("ds260_submitted", "nvc_complete"),
            ("i485j_filed", "i485j_approved"), ("opt_filed", "opt_approved"), ("opt_approved", "opt_card"),
            ("stem_filed", "stem_approved"), ("stem_approved", "stem_card"), ("i539_filed", "i539_approved"),
            # The forms beside the case (read by `_beside`).
            ("n400_filed", "n400_biometrics"), ("n400_filed", "n400_interview"), ("n400_interview", "n400_approved"),
            ("n400_filed", "n400_approved"), ("n400_filed", "n400_denied"), ("n400_filed", "n400_oath"),
            ("n400_interview", "n400_oath"), ("n400_approved", "n400_oath"), ("i751_filed", "i751_biometrics"),
            ("i751_filed", "i751_interview"), ("i751_filed", "i751_approved"), ("i751_interview", "i751_approved"),
            ("i751_filed", "i751_denied"), ("i129f_filed", "i129f_approved"), ("i129f_filed", "i129f_rfe"),
            ("i129f_rfe", "i129f_approved"), ("o1_filed", "o1_approved"),
            ("h4_filed", "h4_approved"), ("h4_ead_filed", "h4_ead_approved"),
            # The H-1B petition, and the family road to a consulate.
            ("h1b_filed", "h1b_rfe_issued"), ("h1b_rfe_issued", "h1b_rfe_answered"), ("h1b_rfe_answered", "h1b_decided"),
            ("h1b_filed", "h1b_decided"), ("i130_receipt", "i130_decided"), ("i130_decided", "nvc_case"),
            ("nvc_case", "nvc_complete"), ("i130_decided", "nvc_complete"), ("nvc_complete", "consular_interview"),
            ("consular_interview", "visa_issued"),
            ("i140_receipt", "i140_noid_issued"), ("i485_receipt", "i485_noid_issued"),
            ("i765_rfe_issued", "i765_rfe_answered"), ("n400_filed", "n400_rfe_issued"),
            ("n400_rfe_issued", "n400_rfe_answered"), ("i751_filed", "i751_rfe_issued"),
            ("i129f_rfe", "i129f_rfe_answered"), ("consular_interview", "consular_admin_processing"),
            ("consular_admin_processing", "consular_documents_sent"), ("consular_admin_processing", "visa_issued"),
            ("consular_documents_sent", "visa_issued"), ("visa_issued", "passport_returned"),
            ("visa_issued", "us_entry"), ("passport_returned", "us_entry"))


def _month(word: str) -> int:
    return MONTHS[word.lower()[:3]]


def _order_of(a: int, b: int) -> str | None:
    """Which order a day like 25/03 or 03/25 settles: 'dmy', 'mdy', or None when it reads both ways."""
    if a > 12 >= b:
        return "dmy"
    if b > 12 >= a:
        return "mdy"
    return None


def _from_match(m: re.Match, order: str) -> tuple[str, bool] | None:
    """(value, has_year): 'YYYY-MM-DD' or 'YYYY-MM' with a year; 'MM-DD' without one. None when it can't be read."""
    try:
        if m.group("iso"):
            d = dt.date(int(m.group("iy")), int(m.group("im")), int(m.group("id")))
            return d.isoformat(), True
        if m.group("ym"):
            return f"{m.group('ymy')}-{m.group('ymm')}", True
        if m.group("my"):
            mo = int(m.group("mym"))
            return (f"{m.group('myy')}-{mo:02d}", True) if 1 <= mo <= 12 else None
        if m.group("num"):
            a, b = int(m.group("a")), int(m.group("b"))
            settled = _order_of(a, b)
            if settled is None and a != b:
                if order not in ("mdy", "dmy"):
                    return None
                settled = order
            month, day = (b, a) if settled == "dmy" else (a, b)
            y = m.group("y")
            if y is None:
                dt.date(2000, month, day)  # a leap year, so Feb 29 passes here and is checked with its year later
                return f"{month:02d}-{day:02d}", False
            year = int(y) + (2000 if len(y) == 2 else 0)
            return dt.date(year, month, day).isoformat(), True
        if m.group("mdy"):
            month, day, y = _month(m.group("mn")), int(m.group("md")), m.group("mdyy")
            if y is None and not m.group("msuf") and 19 <= day <= 30:
                return None  # "aug 23" may be August 2023: a two-digit year reads the same as a day
        elif m.group("dmy"):
            month, day, y = _month(m.group("dmn")), int(m.group("dd")), m.group("dmyy")
        else:
            return f"{m.group('monyy')}-{_month(m.group('monm')):02d}", True
        if y is None:
            dt.date(2000, month, day)
            return f"{month:02d}-{day:02d}", False
        return dt.date(int(y), month, day).isoformat(), True
    except ValueError:
        return None


def parse_date(s: str, posted: dt.date, order: str) -> tuple[str, bool] | None:
    """One date written alone, read in the chat's order ('mdy', 'dmy' or 'unknown')."""
    m = DATE_RE.fullmatch(s.strip())
    return _from_match(m, order) if m else None


def chat_order(samples: list[str]) -> str:
    """The order a chat writes days in, from the days that settle it: at least 10 of them and 9 in 10 agreeing."""
    seen = {"mdy": 0, "dmy": 0}
    for s in samples:
        for m in DATE_RE.finditer(s):
            if m.group("num"):
                o = _order_of(int(m.group("a")), int(m.group("b")))
                if o:
                    seen[o] += 1
    total = seen["mdy"] + seen["dmy"]
    if total < 10:
        return "unknown"
    for o in ("mdy", "dmy"):
        if seen[o] / total >= 0.9:
            return o
    return "unknown"


def _with_year(value: str, field: str, posted: dt.date) -> str | None:
    """A month-day without a year, for a step that just happened (or an appointment ahead): the nearest such year."""
    if field in NEEDS_YEAR:
        return None
    month, day = (int(x) for x in value.split("-"))
    ahead = AHEAD_OK.get(field, 0)
    for year in (posted.year, posted.year - 1, posted.year + 1):
        try:
            d = dt.date(year, month, day)
        except ValueError:
            continue
        if -ahead <= (posted - d).days <= RECENT_DAYS:
            return d.isoformat()
    return None


def _targets(label: str, kind: str) -> list[tuple[str, str | None, str | None]]:
    """(date field, decision field, decision) for one label in one kind of chat ('perm', 'i485', 'mixed', or 'consular':
    a consulate's own chat, where an interview is the consulate's and a bare step names nothing)."""
    if kind == "consular":
        if label == "interview":
            return [("consular_interview", None, None)]
        if label == "interview_notice":
            return [("consular_scheduled", None, None)]
        if label in BARE:
            return []
    if label == "i130_decided":
        return [("i130_decided", "i130_decision", "approved")]
    if label == "h1b_decided":
        return [("h1b_decided", "h1b_decision", "approved")]
    if label == "visa_issued":
        return [("visa_issued", "consular_outcome", "issued")]
    if label == "pd":
        return [("perm_filed" if kind == "perm" else "priority_date", None, None)]
    if label == "filed":
        return {"perm": [("perm_filed", None, None)], "i485": [("i485_receipt", None, None)]}.get(kind, [])
    if label == "received":
        return [("i485_receipt", None, None)] if kind == "i485" else []
    if label == "decided":
        return {"perm": [("perm_decided", "perm_decision", "approved")],
                "i485": [("i485_decided", "i485_decision", "approved")]}.get(kind, [])
    if label == "denied":
        return {"perm": [("perm_decided", "perm_decision", "denied")],
                "i485": [("i485_decided", "i485_decision", "denied")]}.get(kind, [])
    if label == "perm_decided":
        return [("perm_decided", "perm_decision", "approved")]
    if label == "i140_decided":
        return [("i140_decided", "i140_decision", "approved")]
    if label == "rfe_issued":
        return []
    if label == "i140_rfe_issued":
        return [("i140_rfe_issued", "i140_rfe", "rfe")]
    if label == "i485_decided":
        return [("i485_decided", "i485_decision", "approved")]
    if label == "ead_ap":
        return [("ead", None, None), ("ap", None, None)]
    if label in ("ead765", "ap131"):
        return [("ead" if label == "ead765" else "ap", None, None)]
    if label in ("event", "event_221g_over"):
        return []
    return [(label, None, None)]


def _form_before(text: str, forms: re.Pattern = FORM_TOKEN) -> re.Match | None:
    """The form named nearest before a bare step, within 40 characters and the same sentence: whose step it is."""
    tokens = list(forms.finditer(text[-60:]))
    if not tokens:
        return None
    gap = text[-60:][tokens[-1].end():]
    return tokens[-1] if len(gap) <= 40 and not re.search(r"[.!?\n]", gap) else None


def without_other_cases(text: str) -> str:
    """The post with every clause about another case blanked out (OTHER_CASE), the rest as written."""
    return CLAUSE.sub(lambda m: " " if OTHER_CASE.search(m.group(0)) else m.group(0), text or "")


def post_basis(text: str, category: str | None) -> tuple[str | None, bool]:
    """(the category a post's record keeps, whether its basis is unclear), from the post's own words and the category
    read from it (by this parser, the model, or the person's earlier words).

    A category the post names only in another case's clause is dropped. A post that names a family petition as its own
    is "Family", unless it names an employment one too, or a category came from outside its words (a screenshot): then
    its basis is unclear, so the figures count it in neither group. Words that only suggest a family case ("marriage")
    beside an employment step leave it employment-based, as a spouse joining the case."""
    own = without_other_cases(text)
    employment = bool(EMPLOYMENT_CASE.search(own))
    if category and category != "Family" and not employment and EMPLOYMENT_CASE.search(text or ""):
        category = None
    if FAMILY_PETITION.search(own) and (employment or (category and category != "Family")):
        return None, True
    if (FAMILY_PETITION.search(own) or FAMILY_WORDS.search(own)) and not employment and not category:
        return "Family", False
    return category, False


def about_asylum(text: str) -> bool:
    """Whether a post is about an asylum case alone: it names one, and nothing of a green card's road. Its "filed" and
    "approved" are then the I-589's, whatever the chat is about."""
    return bool(ASYLUM_CASE.search(text)) and not any(
        road.search(text) for road in (GREEN_CARD_ROAD, EMPLOYMENT_CASE, FAMILY_PETITION, FAMILY_WORDS))


def _category(text: str) -> str | None:
    found = set()
    own = without_other_cases(text)  # another petition's category is never this case's
    for m in EB.finditer(own):
        if m.group(3) or (m.group(1) == "2" and m.group(2) is None and re.match(r"[- ]?niw", own[m.end():], re.I)):
            found.add("EB-2 NIW")
        elif m.group(1):
            found.add(f"EB-{m.group(1)}")
    if found == {"EB-2", "EB-2 NIW"}:
        return "EB-2 NIW"
    return found.pop() if len(found) == 1 else None


def _earlier(a: str, b: str) -> bool:
    n = min(len(a), len(b))
    return a[:n] <= b[:n]


def _bare_step(label: str, form: str | None, kind: str) -> list[tuple[str, str | None, str | None]]:
    """A bare step ("filed", "approved", "received", "denied") for the form named with it, or the chat's own kind."""
    if form is None:
        return _targets(label, kind)
    form = form.lower()
    if form == "perm":
        return _targets(label, "perm") if label != "received" else []
    named = re.sub(r"[^0-9]", "", form)
    if label in ("decided", "denied") and re.fullmatch(r"gc|green\s*card", form):
        named = "485"  # the green card approved or denied is the I-485's decision; its arriving is the "card" label's
    if named not in ("140", "485"):
        return []
    step = {"decided": "decided", "denied": "decided", "filed": "receipt", "received": "receipt"}[label]
    return [(f"i{named}_{step}", f"i{named}_decision" if step == "decided" else None,
             ("denied" if label == "denied" else "approved") if step == "decided" else None)]


# "Forms received", "Application filed", "Receipt letter emailed": the whole package's step, when the post's own package
# is a green card application (it names the I-485, and no I-140, PERM or wage request whose filing it could be).
PACKAGE_STEP = re.compile(r"\b(?:forms?|applications?|packages?|packets?)\s+(?:(?:was|were|got|all)\s+)?$"
                          r"|^receipt\s+(?:letter|notice)|^noa\s*-?1", re.I)
OTHER_PACKAGE = re.compile(r"\b(?:i[- ]?)?140\b|\bperm\b|\bpwd\b|\bprevailing\s+wage\b|\bh-?1b\b|\bi[- ]?129f?\b", re.I)
NAMES_I485 = re.compile(r"\b(?:i[- ]?)?485\b|\baos\b", re.I)
NAMES_I130 = re.compile(r"\bi[- ]?130\b", re.I)


def _package_step(label: re.Match, before: str, after: str, t: str) -> list[tuple[str, str | None, str | None]]:
    """The receipt a bare "filed" or "received" gives when its words are the package's (PACKAGE_STEP), or nothing."""
    if label.lastgroup not in ("filed", "received") or not NAMES_I485.search(t) or OTHER_PACKAGE.search(t):
        return []
    if not (PACKAGE_STEP.search(before[-30:]) or PACKAGE_STEP.search(label.group(0) + after[:12])):
        return []
    return [("i485_receipt", None, None)] + ([("i130_receipt", None, None)] if NAMES_I130.search(t) else [])


def _both_forms(text: str) -> bool:
    """A sentence naming both the I-140 and the I-485 can't say whose a bare step is."""
    nums = {re.sub(r"[^0-9]", "", f.group(1)) for f in FORM_TOKEN.finditer(text)}
    return {"140", "485"} <= nums


BARE = ("decided", "filed", "denied", "received")


OTHER_FORMS = re.compile(r"\b(ead|ap|combo|i[- ]?765|765|i[- ]?131|131|gc|green\s*card|h-?1b?|h-?4)\b", re.I)


def _subject_form(t: str) -> str | None:
    """The one form a post is about, for a bare step far from any form: the form its opening names, else the only one.

    Never when the post also names a work permit, a travel document, the green card itself or another petition (an
    I-130): their approvals read the same ("Approved - Jan 15"), so a bare step there could be any of them."""
    if OTHER_FORMS.search(t) or OTHER_PETITION_FORM.search(t):
        return None
    for text in (t[:40], t):
        nums = {re.sub(r"[^0-9]", "", f.group(1)) for f in FORM_TOKEN.finditer(text)} & {"140", "485"}
        if len(nums) == 1:
            return nums.pop()
        if len(nums) > 1:
            return None
    return None


# "An RFE for I-130 and I-485" is on two forms: no one form's day.
_RFE_ON_TWO = re.compile(r"\b(?:rfe|evidence)\b[^.\n]{0,30}\b(?:i[- ]?)?(?:130|140|485)\s*(?:and|&|/|\+)\s*(?:i[- ]?)?(?:130|140|485|765|751)\b", re.I)
_GREEN_CARD = re.compile(r"\b(?:i[- ]?485|485|aos|gc|green\s*card)\b", re.I)
# A post naming one of these has another card a bare "card produced" may be.
_OTHER_CARD = re.compile(r"\b(?:ead|(?:i[- ]?)?(?:765|90|751)|opt|stem|work\s+permit|h[- ]?4|replac\w*|renew\w*)\b", re.I)
_NOBODYS_RFE = re.compile(r"\b(?:with\s*out|no|not)\s+(?:an?\s+|any\s+)?$|\b(?:people|others|folks|those)\b[^.!?\n]{0,60}$", re.I)
# Every form an evidence request could be on; only _RFE_HOLDERS have a place for its days.
_RFE_FORMS = re.compile(r"\b(?:(?:i[- ]?)?(485[- ]?j|140|485|130|129f|129|765|751|131|90|539)|"
                        r"(supplement[- ]?j|aos|h-?1b|n[- ]?400|ead|opt|stem|niw|prongs?|medical|i[- ]?693))\b", re.I)
# A medical's request (the I-693) is the I-485's.
_RFE_HOLDERS = {"medical": "i485", "i693": "i485", "140": "i140", "niw": "i140", "prong": "i140", "prongs": "i140", "485": "i485", "aos": "i485", "130": "i130", "129": "h1b", "h1b": "h1b"}


def _rfe_form(label: str, before: str, t: str) -> str | None:
    """The form an evidence request is on: the one its own words or the words just before them name, else the only one
    the whole post names; None with two, or with one that has no place for the day."""
    def names(text):
        return [re.sub(r"[- ]", "", (m.group(1) or m.group(2)).lower()) for m in _RFE_FORMS.finditer(text)]

    if _RFE_ON_TWO.search(t):
        return None
    near = before[-40:]
    near = near[max(near.rfind(c) for c in ".!?\n") + 1:]
    found = names(label) or names(near)[-1:] or list(set(names(t)))
    held = {_RFE_HOLDERS.get(n) for n in found}
    return held.pop() if len(held) == 1 else None


def _card_step(words: str) -> str:
    """A card produced (or being produced, or ordered) was made that day; one mailed, delivered or received arrived."""
    return "card_made" if _CARD_MADE.search(words) else "card"


_CARD_MADE = re.compile(r"produc|order", re.I)
_CARD_SENT = re.compile(r"mail|deliver|receiv|arriv|in\s+hand|got\s+(?:my|the|our)", re.I)


def card_day_was_made(text: str, day: str, posted: dt.date) -> bool:
    """Whether the post writes this day as the day a card was produced or ordered, not as the day it arrived: the
    nearest of those words in the day's own line, or in the whole post when the day isn't written as such."""
    for line in text.splitlines():
        for m in DATE_RE.finditer(line):
            explicit, yearless = dates_written(m.group(0), posted)
            if day not in explicit and day not in yearless:
                continue
            near = [(min(abs(w.start() - m.end()), abs(m.start() - w.end())), made)
                    for rx, made in ((_CARD_MADE, True), (_CARD_SENT, False)) for w in rx.finditer(line)]
            if near:
                return min(near)[1]
    return bool(_CARD_MADE.search(text)) and not _CARD_SENT.search(text)


def _named_step(label: re.Match, before: str, t: str, kind: str):
    """The step a label that names its own step gives (`before`: the post's text up to the label). An evidence request
    answered with no form in its label is the I-140's only when the form named right before it is the I-140, or, with
    none there, the post names the I-140 and not the I-485 (a family package's or an I-485's "RFE response received"
    is neither the I-140's nor a receipt): otherwise nothing."""
    name = label.lastgroup
    if name == "card_made":
        if not _GREEN_CARD.search(t) or _OTHER_CARD.search(t):
            return None
        # Only the green card's, in a post about no other card. "Produced" is the card made; "mailed" the day it was sent.
        return _targets(_card_step(label.group(0)), kind) or None
    if "_rfe_" in name and _RFE_ON_TWO.search(t):
        return None
    if name == "rfe_issued" or name == "i140_rfe_answered" and not I140_NAMED.search(label.group(0)):
        form = _rfe_form(label.group(0), before, t)
        if form is None:
            return None
        name = f"{form}_rfe_{'answered' if name.endswith('answered') else 'issued'}"
        return _targets(name, kind) or None
    return _targets(_card_step(label.group(0)) if name == "card" else name, kind) or None


def _window(t: str, matches: list, i: int) -> str:
    """The text before date i where its label may sit: after the date before it, within WINDOW characters, and never on
    an earlier line that holds a date, so each dated line is read on its own. A line holding only a label ("Approval
    date:") still labels the date on the line below it."""
    m = matches[i]
    start = max(matches[i - 1].end() if i else 0, m.start() - WINDOW)
    if i:
        prev_line_end = t.find("\n", matches[i - 1].end())
        if prev_line_end != -1 and prev_line_end < m.start():
            start = max(start, prev_line_end + 1)
    return t[start:m.start()]


def _label_before(t: str, matches: list, i: int, kind: str):
    """The step a label right before date i names ("Approval date: 07/18"), or None."""
    m = matches[i]
    window = _window(t, matches, i)
    labels = list(LABEL_RE.finditer(window))
    if not labels:
        # A long office name ("transferred to San Fernando Valley field office") starts before the window does.
        line = t[max(t.rfind("\n", 0, m.start()) + 1, matches[i - 1].end() if i else 0):m.start()]
        moved = [lb for lb in LABEL_RE.finditer(line) if lb.lastgroup == "transfer"][-1:]
        if moved and BETWEEN.match(line[moved[0].end():]):
            return _named_step(moved[0], line[:moved[0].start()], t, kind)
    if not labels:
        return None
    gap = window[labels[-1].end():]
    if labels[-1].lastgroup == "nvc_complete":
        gap = _DQ_SINCE.sub(" on ", gap)  # "DQ since March 2026": the day it has stood from
    if not BETWEEN.match(gap) or "rfe" in labels[-1].lastgroup and (
            re.search(r"\.\s", gap) or _NOBODYS_RFE.search(window[:labels[-1].start()])):
        return None  # "got an RFE. 5/11 update" heads the next sentence; "without RFE" and "people who" are no request
    label = labels[-1].lastgroup
    label_at = m.start() - len(window) + labels[-1].start()
    if label not in BARE:
        return _named_step(labels[-1], t[:label_at], t, kind)
    sentence = t[max(t.rfind(". ", 0, label_at), t.rfind("! ", 0, label_at), t.rfind("? ", 0, label_at)) + 1:label_at]
    form = _form_before(t[:label_at])
    if form and form.group(1).lower() != "perm" and _both_forms(sentence):
        return None
    if form is None and _form_before(t[:label_at], OTHER_PETITION_FORM):
        return None  # "I-130 approved": another form's step
    if form is None and kind in ("mixed", "i485"):
        package = _package_step(labels[-1], t[:label_at], t[label_at + len(labels[-1].group(0)):], t)
        if package:
            return package
    if form is None and kind == "mixed":
        return _bare_step(label, _subject_form(t), kind) or None
    if form is None and kind == "i485" and _i140_only(t):
        return None  # an I-140 post in an I-485 chat: its bare step isn't the I-485's
    return _bare_step(label, form.group(1) if form else None, kind) or None


def _starts_line(t: str, m: re.Match) -> bool:
    """True when the date is the first thing on its line (bullets and bold aside)."""
    return bool(LINE_LEAD.fullmatch(t[t.rfind("\n", 0, m.start()) + 1:m.start()]))


def _after_labels(t: str, matches: list, i: int) -> tuple[str, list[re.Match]]:
    """The words written right after date i on its own line when the date comes first, and the labels among them that
    start within STEP_NEAR; ("", []) when the date isn't written first."""
    m = matches[i]
    end = matches[i + 1].start() if i + 1 < len(matches) else len(t)
    seg = t[m.end():end][:60]
    sep = DATE_FIRST_SEP.match(seg)
    if sep and sep.group(0).strip():
        seg = seg[sep.end():]
    elif not _starts_line(t, m):
        return "", []
    # The step is on the date's own line (with no dash or colon, the rest of that line).
    line_end = seg.find("\n")
    seg = (seg if line_end == -1 else seg[:line_end]).lstrip(" *")
    return seg, [lb for lb in LABEL_RE.finditer(seg) if lb.start() <= STEP_NEAR]


def _label_after(t: str, matches: list, i: int, kind: str):
    """The step written right after date i, in a date-first timeline ("Oct 2023 - Perm approved", or a line that starts
    with its date: "Mar 2, 2025 I-140 filed"), or None."""
    seg, labels = _after_labels(t, matches, i)
    if not labels:
        return None
    label = labels[0].lastgroup
    if label not in BARE:
        return _named_step(labels[0], seg[:labels[0].start()], t, kind)
    if _both_forms(seg):
        return None
    forms = list(FORM_TOKEN.finditer(seg))
    if not forms and OTHER_PETITION_FORM.search(seg):
        return None  # "04/23/2026 I-130 approved": another form's step
    if not forms and kind == "i485" and _i140_only(t):
        return None  # an I-140 post in an I-485 chat: its bare step isn't the I-485's
    package = _package_step(labels[0], seg[:labels[0].start()], seg[labels[0].end():], t) if not forms and kind in ("mixed", "i485") else []
    return package or _bare_step(label, forms[0].group(1) if forms else None, kind) or None


# One step's day written more than once, by how close its words are to the step itself: the day an appointment was made
# ("Biometrics scheduled", rank 0) gives way to the appointment (1), that to the day it was moved to (2), and that to the
# day it was attended (3). The work permit's card gives way to its approval, and the first notice (NOA1) to the filing.
_RANKS = (
    (("biometrics", "interview"), re.compile(r"\b(?:completed|attended|done|taken|interviewed)\b", re.I), 3),
    (("biometrics", "interview"), re.compile(r"\brescheduled\b", re.I), 2),
    (("biometrics", "interview"), re.compile(r"\b(?:scheduled|notice)\b", re.I), 0),
    (("ead",), re.compile(r"\bead\s+card\s+(?:was\s+|is\s+|being\s+)*(?:produced|mailed|delivered|received|printed|arrived)\b", re.I), 0),
    (("i485_receipt", "i130_receipt"), re.compile(r"\bnoa\s*-?1\b", re.I), 0),
)
RANKED = frozenset(f for fields, _p, _r in _RANKS for f in fields)


def _rank(field: str, t: str, matches: list, i: int, after: bool) -> int:
    """How close date i's own words are to the step `field` (_RANKS); 1 when they say no more than its name."""
    if after:
        words = _after_labels(t, matches, i)[0]
    else:
        window = _window(t, matches, i)
        labels = list(LABEL_RE.finditer(window))
        words = window[labels[-1].start():] if labels else window
    return next((rank for fields, pattern, rank in _RANKS if field in fields and pattern.search(words)), 1)


def _is_pd_label(t: str, matches: list, i: int) -> bool:
    labels = list(LABEL_RE.finditer(_window(t, matches, i)))
    return bool(labels) and labels[-1].lastgroup == "pd"


RECEIPT_WORD = re.compile(r"\b(?:receipt|received|rd|rcvd)\b", re.I)


def _says_receipt(t: str, matches: list, i: int, after: bool) -> bool:
    """Whether the label that gave date i its step calls it a receipt ("Receipt letter", "I-485 RD"), rather than the
    day it was filed or sent ("Application filed")."""
    labels = _after_labels(t, matches, i)[1][:1] if after else list(LABEL_RE.finditer(_window(t, matches, i)))[-1:]
    return bool(labels) and bool(RECEIPT_WORD.search(labels[0].group(0)))


# One form's filing day, which a post may give twice: the day it was sent and the day USCIS's receipt says.
RECEIPT_FIELDS = frozenset({"i140_receipt", "i485_receipt", "i130_receipt", "h1b_filed"})
ONE_FILING_DAYS = 14


def _one_filing(old: tuple[str, bool], new: tuple[str, bool]) -> tuple[str, bool] | None:
    """Two days one post gives for one form's filing, each (day, labelled a receipt). A filing and its receipt this
    close are one filing: the receipt's day when just one is labelled a receipt (USCIS's received date, which the
    figures time from), else the earlier. Further apart, or either not a full day, they contradict: None."""
    (a, a_receipt), (b, b_receipt) = old, new
    if len(a) != 10 or len(b) != 10 or abs((dt.date.fromisoformat(a) - dt.date.fromisoformat(b)).days) > ONE_FILING_DAYS:
        return None
    if a_receipt != b_receipt:
        return old if a_receipt else new
    return min(old, new)


PAPER_STEPS = ("i485j_filed", "i485j_approved", "opt_filed", "opt_approved", "opt_card", "stem_filed", "stem_approved",
               "stem_card", "i539_filed", "i539_approved", "i129f_filed", "i129f_rfe", "i129f_approved", "o1_filed", "o1_approved",
               "i751_filed", "i751_biometrics", "i751_interview", "i751_approved", "i751_denied", "n400_filed",
               "n400_biometrics", "n400_interview", "n400_approved", "n400_denied", "n400_oath", "h4_filed",
               "h4_approved", "h4_ead_filed", "h4_ead_approved")
# Read since Dec 30 2026: a notice of intent to deny, and the evidence requests on a
# work permit, citizenship, the removal of conditions and the fiancé petition.
NOTICE_STEPS = ("i140_noid_issued", "i485_noid_issued", "i765_rfe_issued", "i765_rfe_answered",
                "n400_rfe_issued", "n400_rfe_answered", "i751_rfe_issued", "i129f_rfe_answered")
DATE_KEYS = ("pwd_filed", "pwd_issued", "perm_filed", "perm_audit", "perm_decided", "priority_date", "i140_receipt",
             "i140_rfe_issued", "i140_rfe_answered", "i140_decided", "i485_receipt", "biometrics", "ead", "ap", "transfer",
             "interview_scheduled", "interview", "i485_decided", "card_made", "card",
             # Since Dec 14 2026: the H-1B petition, the family petition and the consulate.
             "h1b_filed", "h1b_rfe_issued", "h1b_rfe_answered", "h1b_decided", "i130_receipt", "i130_decided",
             "nvc_case", "nvc_complete", "consular_scheduled", "consular_interview", "visa_issued",
             # Since Dec 22 2026: DOL's request for information, and the papers beside a case.
             "perm_rfi", "perm_rfi_answered", *PAPER_STEPS, "i485_rfe_issued", "i485_rfe_answered", "i130_rfe_issued",
             "i130_rfe_answered", "perm_audit_answered", "perm_audit_decided", "nvc_welcome", "nvc_fees_paid",
             "ds260_submitted",
             # Since Dec 24 2026: what follows the consulate's interview (AFTER_INTERVIEW).
             "consular_admin_processing", "consular_documents_sent", "passport_returned", "us_entry", *NOTICE_STEPS)
# Read since Dec 29 2026: an evidence request on the I-485 or I-130, an audit's answer and end, and the visa center's
# welcome letter, fee and DS-260.
LATE_STEPS = ("i485_rfe_issued", "i485_rfe_answered", "i130_rfe_issued", "i130_rfe_answered", "perm_audit_answered",
              "perm_audit_decided", "nvc_welcome", "nvc_fees_paid", "ds260_submitted", *NOTICE_STEPS)
CONSULAR_STEPS = ("nvc_case", "nvc_complete", "consular_scheduled", "consular_interview", "visa_issued")
# What follows a consulate's interview, read since Dec 24 2026, each day as the post states it.
AFTER_INTERVIEW = ("consular_admin_processing", "consular_documents_sent", "passport_returned", "us_entry")
# Whether they're kept. The merge lists a post's days one case at a time, and the Privacy Policy promises that posts from
# the group about 221(g) holds are published only as counts of five or more: the reader's "counts_only" setting for that
# chat keeps its posts out of the merge.
AFTER_INTERVIEW_OPEN = True
# The words of an immigrant case abroad, and of a visa stamped for work, study or a visit, whose 221(g), passport and
# entry read the same and are no green card case's.
IMMIGRANT_ROAD = re.compile(r"\b(?:nvc|dq(?:'?d)?|ds-?260|immigrant\s*visa|consular\s*processing|(?:ir|cr)-?[1-7]|i-?130)\b", re.I)
STAMPING = re.compile(r"\b(?:stamping|drop\s*box|ds-?160|non-?\s*immigrant|h-?1b?|h-?4|l-?[12][ab]?|f-?1|j-?1|o-?1|b-?[12]|tn)\b", re.I)


def _visa_center(out: dict, text: str) -> dict:
    """The National Visa Center's steps as the merge holds them: a welcome letter alone is the day the case opened, and
    a fee is the center's only in an immigrant case's post."""
    out = dict(out)
    if "nvc_welcome" in out and "nvc_case" not in out:
        out["nvc_case"] = out.pop("nvc_welcome")
    if not IMMIGRANT_ROAD.search(text):
        out.pop("nvc_fees_paid", None)
    return out


def _after_interview(out: dict, text: str) -> dict:
    """The reading without a step after the interview that isn't a green card case's, or can't be told: every one
    unless the post is an immigrant case's; a passport back or an entry with no visa day, since a consulate hands a
    passport back with a 221(g) too and an earlier visit is an entry."""
    keep = AFTER_INTERVIEW_OPEN and IMMIGRANT_ROAD.search(text) and not STAMPING.search(text) and not any(f in out for f in ADJUSTMENT_ONLY)
    drop = set() if keep else set(AFTER_INTERVIEW)
    if "visa_issued" not in out:
        drop |= {"passport_returned", "us_entry"}
    if "consular_admin_processing" not in out:
        drop.add("consular_documents_sent")
    return {k: v for k, v in out.items() if k not in drop}


# The steps read since Dec 14 2026: they never vote on whether a post is written date first.
NEW_STEP_FIELDS = frozenset({"i130_receipt", "i130_decided", "h1b_filed", "h1b_decided", "h1b_rfe_issued",
                             "h1b_rfe_answered", *CONSULAR_STEPS, *AFTER_INTERVIEW, *PAPER_STEPS, *LATE_STEPS})
NO_VOTE = NEW_STEP_FIELDS | {"perm_rfi", "perm_rfi_answered"}
# Steps read since Dec 22 2026 (and AFTER_INTERVIEW, since Dec 24): a day of one that can't be right drops that step alone, never the rest of the post, which
# was read without it before.
SPARE_STEPS = (*PAPER_STEPS, *AFTER_INTERVIEW, *LATE_STEPS, "perm_rfi", "perm_rfi_answered")


def _without_bad_spares(out: dict) -> dict:
    """The reading without any spare step that contradicts the order of the steps around it."""
    bad = {f for a, b in IN_ORDER if a in out and b in out and not _earlier(out[a], out[b]) for f in (a, b) if f in SPARE_STEPS}
    return {k: v for k, v in out.items() if k not in bad}
NEW_DECISIONS = frozenset({"i130_decision", "h1b_decision", "consular_outcome", "h1b_premium", "h4_ead_route"})
# An I-130 and an I-485 named together on one line, other forms of the package between them ("I-485 and I-130 filed
# concurrently", "130 & 485 submitted", "i765, i485, i130 submitted"): the line's date is both forms' step.
_PACKAGE = r"(?:[\s,&/+]+(?:and\s+)?(?:i[- ]?)?(?:131|765|864|693)\b)*[\s,&/+]+(?:and\s+)?(?:i[- ]?)?"
BOTH_PETITIONS = re.compile(rf"\b(?:i[- ]?)?(?:130{_PACKAGE}485|485{_PACKAGE}130)\b", re.I)
TWINS = {"i130_receipt": ("i485_receipt", None, None), "i485_receipt": ("i130_receipt", None, None),
         "i130_decided": ("i485_decided", "i485_decision", "approved"),
         "i485_decided": ("i130_decided", "i130_decision", "approved")}


# The I-485 and its Supplement J named together on one line ("I-485, I-765, I-485J filed"): the line's date is both's.
WITH_SUPPLEMENT = re.compile(r"\b(?:i[- ]?)?485(?:[\s,&/+*]|\band\b|\b(?:i[- ]?)?(?:131|765|130|140|864|693)\b)+supplement-j\b", re.I)
SUPPLEMENT_TWINS = {"i485j_filed": ("i485_receipt", None, None), "i485j_approved": ("i485_decided", "i485_decision", "approved")}


def _with_twins(targets: list, t: str, m: re.Match, pd_label: bool, prev_end: int = 0, next_start: int | None = None) -> list:
    """A date's steps with the other petition's same step when its own stretch of the line (from the date before it to
    the date after it) names the I-130 and the I-485 together, and, for a family petition's receipt under a PD label,
    the priority date it is."""
    start = max(t.rfind("\n", 0, m.start()) + 1, prev_end)
    end = t.find("\n", m.end())
    end = len(t) if end == -1 else end
    if next_start is not None:
        end = min(end, next_start)
    out = list(targets)
    if BOTH_PETITIONS.search(t[start:end]):
        for field, _d, decision in targets:
            twin = TWINS.get(field)
            if twin and decision in (None, "approved") and all(f != twin[0] for f, _x, _y in out):
                out.append(twin)
    if WITH_SUPPLEMENT.search(t[start:end]):
        for field, _d, _v in targets:
            twin = SUPPLEMENT_TWINS.get(field)
            if twin and all(f != twin[0] for f, _x, _y in out):
                out.append(twin)
    if pd_label and any(f == "i130_receipt" for f, _x, _y in targets) and all(f != "priority_date" for f, _x, _y in out):
        out.append(("priority_date", None, None))
    return out
ADJUSTMENT_ONLY = ("i485_receipt", "biometrics", "ead", "ap", "transfer", "i485_decided", "card_made", "card")
# A decision that isn't a "<form>_decision": the consulate's own words (lib_reported_cases.CONSULAR_OUTCOMES).
OUTCOME_FIELDS = ("consular_outcome",)
LONE_DECISION_DAYS = ("visa_issued",)  # a day that is itself a decision, like a "<form>_decided"


def sound(out: dict, posted: dt.date, own: bool, partial: bool = False) -> bool:
    """The checks every reading of a post must pass, however it was read.

    A date, and either a second date or a decision the poster gives as their own; no date before 2000 or after the post
    (an appointment may be ahead); a lone decision day within two months of the post; the steps in order. With
    `partial`, the poster's own single step passes too: it is stored to join their later posts and never listed
    (build_reported_cases.py)."""
    dates = [f for f in DATE_KEYS if out.get(f)]
    decisions = [f for f in out if f.endswith("_decision") or f in OUTCOME_FIELDS]
    # The newest steps never make a post a report on their own, so a post read as nothing before them keeps its saved
    # model reading.
    counted = [f for f in dates if f not in NOTICE_STEPS]
    if not dates or (len(counted) < 2 and not (own and (decisions or partial))):
        return False
    for f in dates:
        v = out[f]
        if v[:4] < "2000":
            return False
        if len(v) == 10:
            if (dt.date.fromisoformat(v) - posted).days > AHEAD_OK.get(f, 1):
                return False
        elif v > posted.isoformat()[:7] and f not in AHEAD_OK:
            return False
    if len(counted) == 1 and (counted[0].endswith("_decided") or counted[0] in LONE_DECISION_DAYS) \
            and len(out[counted[0]]) == 10 and (posted - dt.date.fromisoformat(out[counted[0]])).days > ANNOUNCED_WITHIN:
        return False  # "Perm certified: 7/14/23" posted a year later is a filing day, written after the news
    return all(_earlier(out[a], out[b]) for a, b in IN_ORDER if a in out and b in out)


def _year_slip(out: dict, at: dict[str, int], posted: dt.date) -> dict | None:
    """The reading with a year typed one behind put right, or None (the post then reads as nothing, as before).

    A step out of order with the step it follows ("I-485 filed 09/11/2026 ... Interviewed 12/08/2025") is moved to the
    post's year only when every such step is a full day in the year before the post's, written after the step it
    follows; those steps are fewer than half the post's days, so the rest outvote them; and the timeline then runs in
    order as written. One date against one ("filed 09/11/2026, approved 12/09/2025") can't say which year is the slip.
    Decided for the outside review's Providence timeline, Dec 13 2026."""
    behind = str(posted.year - 1)
    late: set[str] = set()
    for a, b in IN_ORDER:
        if a in out and b in out and not _earlier(out[a], out[b]):
            if not (len(out[b]) == 10 and out[b][:4] == behind and a in at and b in at and at[b] > at[a]):
                return None
            late.add(b)
    days = [f for f in DATE_KEYS if f in out and len(out[f]) == 10]
    if not late or 2 * len(late) >= len(days):
        return None
    fixed = dict(out)
    for f in late:
        try:
            fixed[f] = dt.date.fromisoformat(out[f]).replace(year=posted.year).isoformat()
        except ValueError:  # February 29th
            return None
    written = [fixed[f] for f in sorted((f for f in DATE_KEYS if f in fixed and f in at), key=lambda f: at[f])]
    return fixed if all(_earlier(x, y) for x, y in zip(written, written[1:])) else None


RELATIVE = {"today": 0, "this morning": 0, "tonight": 0, "yesterday": 1}


def written_dates(text: str, posted: dt.date) -> set[str]:
    """Every date a post writes, read every plausible way: a reading that returns a date outside this set made it up.

    A day that reads both ways gives both; a day without a year gives the post's year and the years either side; a day
    also gives its month; "today" and "yesterday" give the post's day and the day before."""
    explicit, yearless = dates_written(text, posted)
    return explicit | yearless


def dates_written(text: str, posted: dt.date) -> tuple[set[str], set[str]]:
    """written_dates, split: (the readings of dates written with a year, "today" and "yesterday" among them; the
    readings a day without a year gives). A reading in the second set alone took its year from the post."""
    t = " ".join((text or "").split())
    found: set[str] = set()
    yearless: set[str] = set()
    for m in DATE_RE.finditer(t):
        if m.group("mdy") and not m.group("mdyy") and not m.group("msuf"):
            # "March 19" is a day here as well as a possible month and year: a guard takes every reading.
            month, day = _month(m.group("mn")), int(m.group("md"))
            for year in (posted.year - 1, posted.year, posted.year + 1):
                try:
                    d = dt.date(year, month, day).isoformat()
                    yearless.update({d, d[:7]})
                except ValueError:
                    pass
        for order in ("mdy", "dmy"):
            read = _from_match(m, order)
            if read is None:
                continue
            value, has_year = read
            values = [value] if has_year else []
            if not has_year:
                month, day = (int(x) for x in value.split("-"))
                for year in (posted.year - 1, posted.year, posted.year + 1):
                    try:
                        values.append(dt.date(year, month, day).isoformat())
                    except ValueError:
                        pass
            for v in values:
                (found if has_year else yearless).update({v, v[:7]})
    low = t.lower()
    for word, back in RELATIVE.items():
        if re.search(rf"\b{word}\b", low):
            d = posted - dt.timedelta(days=back)
            found.update({d.isoformat(), d.isoformat()[:7]})
    return found, yearless


OTHER_MOVED = re.compile(r"\b(?:i[- ]?)?(?:765|131|539|130|140|129)\b|\bead\b|\bh-?[14]b?\b", re.I)
I485_NAMED = re.compile(r"\b(?:i[- ]?)?485\b|\baos\b", re.I)


# The forms beside a green card case, read since Dec 29 2026: the N-400, the I-751, the K-1's I-129F, an O-1 petition, a
# student's OPT and STEM OPT, an H-4 and any other I-539. Their posts are bare timelines ("Applied 3/4, Biometrics 4/1,
# Interview 5/3, Oath 6/1"), so whose step a date is comes from the form named nearest it: on its own line, else on the
# heading or dated line above, else the post's one form. A post giving the old green card's days beside them keeps those
# days on the green card, and no day of one of these forms is ever read as an I-485's.
_FORM_NAMES = (
    ("stem", r"\bstem\s*(?:opt)\b|\bstem\s+(?:extension|ead)\b|\bopt\s+(?:stem\s+)?extension\b"),
    ("opt", r"\bopt\b"),
    ("h4ead", r"\bh[- ]?4\s*ead\b|\bh[- ]?4\b[^.\n]{0,12}\b(?:ead|i-?765|work\s*permit)\b|\bi[- ]?765\b[^.\n]{0,20}\bh[- ]?4\b"),
    ("h4", r"\bh[- ]?4\b"),
    ("n400", r"\bn[- ]?400\b|\bnaturali[sz]\w*|\bcitizenship\s+(?:application|interview|test)\b|\boath\b"),
    ("i751", r"\b(?:i[- ]?|1-)?751\b|\bremov\w*\s+(?:of\s+)?(?:the\s+)?conditions\b|\broc\b"),
    ("i129f", r"\b(?:i[- ]?)?129[- ]?f\b|\bk[- ]?1\b|\bfianc[eé]\w*"),
    ("o1", r"\bo[- ]?1[ab]?\b(?![- ]?\d)"),
    ("i539", r"\b(?:i[- ]?)?539\b"),
    # Another petition's name: its steps stay where the rest of the reader puts them.
    ("other", r"\b(?:i[- ]?)?(?:485j?|130|140)\b|\baos\b|\badjustment\b|\bperm\b|\bpwd\b|\bh-?1b?\b|\bi[- ]?129\b(?![- ]?f)"
              r"|\bnvc\b|\bds-?260\b|\bi[- ]?131\b|\b(?:eb[- ]?[1-5]\w*|niw)\b"
              r"|\bf?[- ]?2[ab]\b|\b(?:ir|cr)[- ]?[1-7]\b|\bupgrad\w*\s+(?:to\s+)?(?:f[- ]?[1-4]|ir|cr|spouse)\b"),
    # The card itself: in passing ("I'm a green card holder") it names no step.
    ("gc", r"\bgreen\s*card\b|\bgc\b"),
)
_FORM_RE = re.compile("|".join(f"(?P<{n}>{p})" for n, p in _FORM_NAMES), re.I)
_BESIDE = frozenset({"stem", "opt", "h4ead", "h4", "n400", "i751", "i129f", "o1", "i539"})
# The forms whose names are a status as often as a filing: read only in a post about nothing of the green card.
_STATUS_LIKE = frozenset({"stem", "opt", "h4ead", "h4", "o1", "i539"})
_NAMED_ONLY = _STATUS_LIKE
# Words an I-485 writes and a status-like form's post doesn't: beside them the form named is only the status held.
_ADJUSTING = re.compile(r"\b(?:rd|pd|priority\s+date|transferr?\w*|fo|field\s+office|concurrent\w*|adjust\w*)\b", re.I)
# A K-1 the person came on ("on a K1", "from K-1") is how they entered, never the petition these days are about.
_ENTRY_BEFORE = re.compile(r"\b(?:on|from|with)\s+(?:a\s+|the\s+|my\s+)?$", re.I)
# "On STEM OPT", "from OPT", "to STEM OPT": the status a person holds or moved to, no petition of these days.
_STATUS_BEFORE = re.compile(r"\b(?:on|from|to|under)\s+(?:a\s+|the\s+|my\s+)?$", re.I)
# A form still ahead of the person ("a 2 year card until the I-751"): its name says nothing about the post's days.
_STILL_AHEAD = re.compile(r"\b(?:until|till|before|then|later|future|eligible\s+(?:for|to\s+file))\s+(?:the\s+|my\s+|an?\s+|to\s+file\s+)?$", re.I)
HEADING_CHARS = 60  # a line this short naming a form, with no date, heads the lines under it
# The steps only these forms' posts name, beside the reader's own labels.
_SIDE_LABEL = re.compile(
    r"\b(?P<oath_notice>oath(?:\s*ceremony)?\s*(?:notice|letter|scheduled|schedule)(?:\s*(?:mailed|received|sent|date|on|for))?)\b"
    r"|\b(?P<oath>oath(?:\s*ceremony)?(?:\s*(?:date|on))?|sworn(?:\s*in)?(?:\s*on)?)\b"
    r"|\b(?P<noa2>noa\s*-?2(?:\s*(?:received|date))?)\b"
    r"|\b(?P<card_in_hand>(?:card|ead)\s*(?:was\s*)?(?:received|delivered|arrived|in\s*hand)(?:\s*(?:date|on))?)\b", re.I)
# What a day still to come or a plan reads like, just before its label.
_NOT_YET = re.compile(r"\b(?:will|plan\w*|eligib\w*|can|could|going\s+to|hop\w*|expect\w*|want\w*|due|not\s+yet|apply\s+on)\b", re.I)
# What may sit between these forms' label and its date besides BETWEEN's words: the form's own name and "for my".
_FILLER = re.compile(r"\b(?:for|my|our|the|a|an|online|application|form|petition)\b", re.I)
_FIELDS = {
    "n400": {"filed": "n400_filed", "bio": "n400_biometrics", "interview": "n400_interview", "approved": "n400_approved",
             "denied": "n400_denied", "oath": "n400_oath"},
    "i751": {"filed": "i751_filed", "bio": "i751_biometrics", "interview": "i751_interview", "approved": "i751_approved",
             "denied": "i751_denied"},
    "i129f": {"filed": "i129f_filed", "rfe": "i129f_rfe", "approved": "i129f_approved"},
    "o1": {"filed": "o1_filed", "approved": "o1_approved"},
    "opt": {"filed": "opt_filed", "approved": "opt_approved", "card": "opt_card"},
    "stem": {"filed": "stem_filed", "approved": "stem_approved", "card": "stem_card"},
    "h4": {"filed": "h4_filed", "approved": "h4_approved"},
    "h4ead": {"filed": "h4_ead_filed", "approved": "h4_ead_approved"},
    "i539": {"filed": "i539_filed", "approved": "i539_approved"},
}
# A reader label as (form it names or None, step). A label that names another petition isn't here, so it stays as read.
_STEP_OF = {"filed": "filed", "received": "filed", "decided": "approved", "denied": "denied", "biometrics": "bio",
            "interview": "interview", "interview_notice": "notice", "ead": "approved", "card": "card", "oath": "oath",
            "oath_notice": "oath_notice", "noa2": "approved", "card_in_hand": "card", "rfe_issued": "rfe"}
_NAMED_STEP = {f"{f}_{s}": (f, s) for f in ("opt", "stem") for s in ("filed", "approved", "card")}
_NAMED_STEP.update({"i539_filed": ("i539", "filed"), "i539_approved": ("i539", "approved")})
# A post's own words on how an H-4 work permit went in (convex/lib/communityTimeline.ts h4EadRoute's two answers).
_WITH_I539 = re.compile(r"\b(?:bundl\w*|concurrent\w*|together\s+with|along\s+with|filed\s+with|with\s+(?:my\s+)?(?:i-?539|h-?4\s+ext\w*))", re.I)
_ALONE = re.compile(r"\b(?:stand[- ]?alone|ead\s+only|only\s+(?:the\s+)?h-?4\s*ead|separately)\b", re.I)


def _forms_in(text: str) -> list[tuple[int, str]]:
    return [(m.start(), m.lastgroup) for m in _FORM_RE.finditer(text) if not _STILL_AHEAD.search(text[:m.start()])
            and not (m.lastgroup == "i129f" and _ENTRY_BEFORE.search(text[:m.start()]))
            and not (m.lastgroup in ("stem", "opt") and _STATUS_BEFORE.search(text[:m.start()]))]


def _post_form(t: str) -> str | None:
    """The one form beside the case the whole post is about, or None: a second one, or another petition, leaves it to
    each line. A status-like form isn't the post's own beside the green card either."""
    named = {f for _p, f in _forms_in(t)}
    mine = named & _BESIDE
    if "h4ead" in mine:
        mine -= {"h4"}
    if len(mine) != 1 or "other" in named:
        return None
    form = mine.pop()
    return None if form in _STATUS_LIKE and ("gc" in named or _ADJUSTING.search(t)) else form


def _last_form(words: str) -> str | None:
    """The form named last in a date's own words, within its sentence."""
    found = _forms_in(words[words.rfind(". ") + 1:])
    return found[-1][1] if found else None


# What "received" or "submitted" names when it isn't the form: a request, a notice, an answer, an inquiry.
_NOT_THE_FORM = re.compile(r"\W*(?:an?\s+)?(?:\w+\s+){0,2}(?:rfe|notice|response|inquiry|request|reply|extension\s+letter)\b", re.I)
_ACCOUNT_SCHEDULED = re.compile(r"\bwe\s+scheduled\b", re.I)
_PETITION = re.compile(r"129|\bnoa\s*-?\s*2\b|\bpetition\b", re.I)
_UPGRADE_BEFORE = re.compile(r"\bupgrad\w*[^\n]{0,40}$", re.I)
# The account history's own receipt sentence: its screenshot's dates are often read apart from their lines.
_ACCOUNT_RECEIPT = re.compile(r"\b(?:sent\s+you\s+a|appointment)\s+receipt\s+notice\b", re.I)
# A history entry's date before "We have approved" is that entry's day, whatever "Receipt" line sits above it.
_ACCOUNT_OUTCOME = re.compile(r"\W{0,4}we\s+(?:have\s+)?(?:approved|ordered|produced)\b", re.I)
_BIO_NOTICE = re.compile(r"\bnotice\s*(?:date\s*)?[:\-]?\s*(?:on\s+)?$", re.I)
_PENDING_APPROVAL = re.compile(r"\bpending\s+approval\s*(?:on|as\s+of|since)?\s*[:\-]?\s*$", re.I)
_EITHER_OUTCOME = re.compile(r"\bapproval\s+or\s+denial\b[^\n\d]{0,10}\n?[^\n\d]{0,10}$", re.I)
_PREMIUM_NOTICE = re.compile(r"\bfiled\s+under\s+(?:the\s+)?premium\b", re.I)
_MOVED_APPOINTMENT = re.compile(r"\b(?:resched\w*|cancel\w*|postpon\w*|de-?scheduled)\b", re.I)
_INTERVIEW_NOTICE = re.compile(r"\bnotice\s+(?:of\s+|for\s+)?(?:\w+\s+)?interview\b"
                               r"|\breceived\s+(?:an?\s+|my\s+|the\s+)?interview\s+(?:letter|notif\w*|invit\w*|schedul\w*|appointment)\b", re.I)
# "Naturalization" alone is as often the petitioner becoming a citizen: beside another petition it heads nothing.
_BARE_CITIZEN = re.compile(r"\bnaturali[sz]\w*", re.I)


def _side_labels(text: str) -> list[re.Match]:
    """The labels a form beside the case can take: a bare "EAD" names the card, never its approval, and "received" before
    "RFE" is a request's arrival, never a filing."""
    return [x for x in (*_SIDE_LABEL.finditer(text), *LABEL_RE.finditer(text))
            if not (x.lastgroup == "ead" and not re.search(r"approv|receiv", x.group(0), re.I))
            and not (x.lastgroup in ("received", "filed") and not x.group(0).lower().startswith("receipt")
                     and _NOT_THE_FORM.match(text[x.end():]))]


def _side_label(t: str, matches: list, i: int, after: bool):
    """(label name, the words it sits in) for date i: a label right before it, or right after it on its line."""
    if after:
        seg, _ = _after_labels(t, matches, i)
        found = sorted(_side_labels(seg), key=lambda x: (x.start(), -x.end()))
        found = [x for x in found if x.start() <= STEP_NEAR]
        return (found[0].lastgroup, seg) if found else (None, "")
    window = _window(t, matches, i)
    found = _side_labels(window)
    if not found:
        return None, ""
    best = max(found, key=lambda x: (x.end(), x.end() - x.start()))
    gap = _FILLER.sub(" ", _FORM_RE.sub(" ", window[best.end():]))
    if not BETWEEN.match(gap) or _NOT_YET.search(window[max(0, best.start() - 25):best.start()]):
        return None, ""
    return best.lastgroup, window


def _date_above(t: str, m: re.Match) -> bool:
    """True when a date on its own line sits in a history that writes each date over its step, so the step on the line
    above it is the previous date's: dates and step lines take turns, a date comes first and a step line comes after."""
    lines = [x.strip() for x in t.split("\n")]
    i = t.count("\n", 0, m.start())

    def bare(k: int) -> bool:
        return 0 <= k < len(lines) and len(DATE_RE.sub("", lines[k]).strip(" *-:.,_()|")) == 0 and bool(DATE_RE.search(lines[k]))

    def step(k: int) -> bool:
        return 0 <= k < len(lines) and not DATE_RE.search(lines[k]) and bool(LABEL_RE.search(lines[k]))

    if not (bare(i) and step(i + 1)):
        return False
    while step(i - 1) and bare(i - 2):
        i -= 2
    return not step(i - 1)


def _beside(t: str, matches: list, posted: dt.date, order: str) -> tuple[set[int], dict[str, str]]:
    """(the dates that belong to a form beside the case, its fields read from them). A claimed date is never read as
    the green card's; a field given two days at the same closeness (_RANKS) is left out."""
    whole = _post_form(t)
    if not any(f in _BESIDE for _p, f in _forms_in(t)):
        return set(), {}
    claimed: set[int] = set()
    got: dict[str, dict[str, int]] = {}  # field -> day -> rank
    context: str | None = None if whole == "i129f" else whole  # a K-1 post's bare days are as often the green card's
    # A post headed by the I-485 is about it: a form named further down ("RFE (naturalization proof)") heads nothing.
    carries = not I485_NAMED.search(t.split("\n", 1)[0])
    pos = 0
    for line in t.split("\n"):
        start, pos = pos, pos + len(line) + 1
        here = [k for k in range(len(matches)) if start <= matches[k].start() < pos]
        headed = re.sub(r"\([^)]*\)?", " ", line)
        if "other" in {f for _p, f in _forms_in(t)}:
            headed = _BARE_CITIZEN.sub(" ", headed)
        line_forms = [f for _p, f in _forms_in(headed)]
        for i in here:
            m = matches[i]
            after = bool(_starts_line(t, m) and _after_labels(t, matches, i)[1]) or bool(
                _starts_line(t, m) and _SIDE_LABEL.search(t[m.end():pos - 1][:STEP_NEAR + 20]))
            label, words = _side_label(t, matches, i, after)
            if label is None or not after and _date_above(t, m):
                continue
            if label in _NAMED_STEP:
                form, step = _NAMED_STEP[label]
            elif label in _STEP_OF:
                step = _STEP_OF[label]
                near = _forms_in(words[max(words.rfind(". ") + 1, 0):] if not after else words)
                before = [f for p, f in _forms_in(line[:m.start() - start]) if f != "gc" or not near]
                if step in ("oath", "oath_notice"):
                    form = "n400"
                else:
                    form = (near[-1][1] if near else before[-1] if before else context)
            else:
                continue
            if step == "rfe" and (form != "i129f" or len(re.findall(r"\brfes?\b", t[start:m.start()], re.I)) > 1):
                # Only the I-129F has a place here for its request. A line naming it twice before the day can't say
                # whether the day is the request's or its answer's arrival.
                continue
            if form == "opt" and whole == "stem":
                form = "stem"  # "Stem Opt" cut at the window: the post names no other OPT
            if form not in _BESIDE:
                continue
            if label in _STEP_OF and not near and not before and "other" in line_forms \
                    and not _BESIDE.intersection(line_forms):
                continue  # the line's own words name another petition, whatever heads the post
            if step == "interview" and _INTERVIEW_NOTICE.search(words):
                step = "notice"
            if step in ("bio", "interview") and _ACCOUNT_SCHEDULED.search(t[max(0, m.start() - 90):m.start()]):
                step = "notice"  # "We scheduled an appointment": the account's own line, dated the day it was sent
            if form == "h4" and ("h4ead" in line_forms or step == "approved" and label == "ead"):
                form = "h4ead"
            if form == "i129f" and (step not in ("filed", "rfe", "approved") or step == "approved" and not _PETITION.search(words)):
                continue  # its consulate steps are the consulate's, and a bare "K-1 approved" is as often the visa
            # A notice is its own step's day only while that step is still ahead.
            if form == "h4" and "h4ead" in {f for _p, f in _forms_in(t)} and not re.search(r"ext|539|status", words, re.I):
                continue  # beside an H-4 work permit, a bare H-4 step can't say which it is
            field = _FIELDS[form].get({"notice": "bio" if label == "biometrics" else "interview",
                                       "oath_notice": "oath"}.get(step, step))
            # A status-like form in a post about something else claims a date only for a step it names right there.
            if form in _NAMED_ONLY and whole != form and not (field and (label in _NAMED_STEP or form == _last_form(words))):
                continue
            if form in _NAMED_ONLY and form not in {f for _p, f in _forms_in(t[:pos])}:
                continue  # a status named only after the dates is no heading for them
            if step == "filed" and form in _STATUS_LIKE and label == "received" and _PREMIUM_NOTICE.search(t):
                continue  # a premium notice's "received" day may be the upgrade's, not the filing's
            claimed.add(i)
            read = _from_match(m, order)
            if not field or read is None:
                continue
            value, has_year = read
            v = value if has_year else _with_year(value, field, posted)
            if v is None or v < "2000" or len(v) == 10 and (dt.date.fromisoformat(v) - posted).days > AHEAD_OK.get(field, 1) \
                    or len(v) == 7 and v > posted.isoformat()[:7] \
                    or not has_year and dt.date.fromisoformat(v) > posted:
                continue  # a day with no year is never one still to come
            if field.endswith("_biometrics") and _BIO_NOTICE.search(t[max(0, m.start() - 60):m.start()]) \
                    and not (len(v) == 10 and dt.date.fromisoformat(v) > posted):
                continue  # a past day beside "appointment notice" is the day the letter came
            if step in ("approved", "denied") and _EITHER_OUTCOME.search(t[max(0, m.start() - 60):m.start()]):
                continue  # a tracker's "(Approval or Denial)" names a stage, never the outcome
            if step == "approved" and _PENDING_APPROVAL.search(t[max(0, m.start() - 40):m.start()]):
                continue
            if step == "filed" and _ACCOUNT_OUTCOME.match(t, m.end()):
                continue
            if step == "filed" and _ACCOUNT_RECEIPT.search(words) and any(
                    other and other[1] and other[0] < v for other in (_from_match(x, order) for x in matches)):
                continue  # a history's filing is its oldest day; with an older one beside it, this is a later line's
            if step in ("notice", "oath_notice") and not (len(v) == 10 and dt.date.fromisoformat(v) > posted):
                continue  # the day a notice was sent is no step of these forms
            rank = next((r for fields, pattern, r in _RANKS if field.split("_", 1)[1] in fields and pattern.search(words)), 1)
            if step == "filed" and _last_form(words) == form:
                rank = max(rank, 2)  # a filing named with its form outranks a bare "received" or "submitted"
            got.setdefault(field, {})[v] = max(rank, got.get(field, {}).get(v, 0))
        named = {f for f in line_forms if f != "gc" or here}
        if carries and named and (here or len(line) <= HEADING_CHARS):
            context = named.pop() if len(named) == 1 else None
    # The day a petition was moved to premium is the upgrade's, whatever an account's receipt line calls it.
    upgraded = {read[0][-5:] for m in matches if _UPGRADE_BEFORE.search(t[:m.start()]) and (read := _from_match(m, order))
                and len(read[0]) >= 5}
    out: dict[str, str] = {}
    for field, days in got.items():
        if field.endswith("_filed"):
            days = {d: r for d, r in days.items() if len(d) < 10 or d[-5:] not in upgraded}
            if not days:
                continue
        top = max(days.values())
        best = [d for d, r in days.items() if r == top]
        best = [d for d in best if not any(o != d and o.startswith(d) for o in best)]  # a month gives way to its day
        if field.endswith(("_interview", "_biometrics")) and top <= 1 and _MOVED_APPOINTMENT.search(t):
            continue  # the appointment moved, and this may be the day it left
        if len(best) == 1:
            out[field] = best[0]
    if "h4_ead_filed" in out or "h4_ead_approved" in out:
        # Only a line about the H-4 says how its permit went in: an I-485 beside it is "filed with" plenty else.
        said = [x for x in t.split("\n") if {f for _p, f in _forms_in(x)} & {"h4", "h4ead", "i539"} and not I485_NAMED.search(x)]
        alone, together = any(_ALONE.search(x) for x in said), any(_WITH_I539.search(x) for x in said)
        if alone != together:
            out["h4_ead_route"] = "alone" if alone else "with-i539"
    return claimed, out


FIRST_PERSON = re.compile(r"\b(?:i|we|my|mine|our|i'm|i've)\b", re.I)
# A consulate's own chat shortens its statements to "F2A DQ January 2025": a short one that asks nothing, names nobody else
# and speaks of no queue is the writer's own.
SHORT_STATEMENT = 80
_NOT_OWN_DQ = re.compile(r"\?|\b(?:any(?:one|body)?|some(?:one|body)?|who|he|she|they|you|your|guys|up\s*to|until|before|after|"
                         r"now|current|cases|cut[- ]?off|schedul\w*)\b", re.I)
# "Processing DQ of March 2026" is what the NVC's scheduling tool prints, never the writer's own qualification.
_TOOL_DQ = re.compile(r"\bprocessing\s+(?:the\s+)?(?:dq\b|documentarily)", re.I)
# A step a post tells of a relative's case: a single one can't be told from the poster's own, so it's never kept.
KIN = re.compile(r"\b(?:wife|husband|spouse|partner|fianc[eé]e?|mom|mum|dad|mother|father|parents?|brother|sister"
                      r"|son|daughter)(?:'s)?\b", re.I)


# A USCIS account's history read off a screenshot, its status lines and its days in two columns: every status, then
# every day, newest first. Which day is which status can't be told, except at the ends.
_HISTORY_SAYS = re.compile(r"\bsent you a receipt notice\b|\bCase Was (?:Denied|Approved)\b", re.I)
_HISTORY_FORM = re.compile(r"\bForm\s+[I|]-?(\d{3})\b", re.I)
_TOP_STATUS = re.compile(r"\bCase Was (Denied|Approved)\b", re.I)


def _bare_day(line: str) -> str | None:
    """The full day a line holds and nothing else, or None."""
    m = DATE_RE.fullmatch(line.strip(" *-"))
    read = m and _from_match(m, "mdy")
    return read[0] if read and read[1] and len(read[0]) == 10 else None


def _history_columns(t: str) -> str:
    """A detached account history rewritten as the two steps its ends can show: the oldest day is the receipt when the
    receipt notice is listed, and the newest is the decision when the page's status is a decision. The days between are
    left out."""
    lines = t.split("\n")
    at = len(lines)
    while at and _bare_day(lines[at - 1]):
        at -= 1
    days = [_bare_day(x) for x in lines[at:]]
    head = "\n".join(lines[:at])
    if len(days) < 3 or not _HISTORY_SAYS.search(head):
        return t
    form = _HISTORY_FORM.search(head) or re.search(r"\bI-?(485|140)\b", head, re.I)
    if not form:
        return head
    out = [head]
    if "receipt notice" in head:
        out.append(f"I-{form[1]} filed {min(days)}")
    status = _TOP_STATUS.search(head)
    if status:
        out.append(f"I-{form[1]} {status[1].lower()} {max(days)}")
    return "\n".join(out)


def _listed_lines(t: str) -> str | None:
    """A long post's own timeline without the talk around it, or None when it has none: at least three lines that
    each date a step, none of them supposing anything. A story after the list ("he asked if we have insurance")
    says nothing about its days."""
    dated = [x for x in t.split("\n") if DATE_RE.search(x)]
    if sum(1 for x in dated if LABEL_RE.search(x)) < 3 or any(SUPPOSING.search(x) for x in dated):
        return None
    return "\n".join(x for x in t.split("\n")
                     if DATE_RE.search(x) or len(x) <= HEADING_CHARS and not SUPPOSING.search(x))


def _after_the_list(v: str, matches: list, order: str, posted: dt.date) -> bool:
    """Whether a day with no year, read as still to come, could as well be one of this timeline's past days: the post
    writes a day in full that is no later than the same day in the post's own year."""
    past = f"{posted.year}{v[4:]}"
    if past > posted.isoformat():
        return False
    return any(read[1] and len(read[0]) == 10 and read[0] <= past
               for read in (_from_match(m, order) for m in matches) if read)


# A family petition's timeline as one template writes it ("Visa Category: IR1", "PD:", "RFE: Yes (date)",
# "Approved:"): its bare words are the I-130's.
_FAMILY_TEMPLATE = re.compile(r"(?im)^\W*visa category\s*[:=]\s*(?:ir|cr|f[1-4])")
_TEMPLATE_LINES = (
    (re.compile(r"(?im)^(\W*)(?:pd(?:\s*date)?|priority date)\s*:\s*(.+)$"), r"\1I-130 filed: \2\n\1PD: \2"),
    (re.compile(r"(?im)^(\W*)(?:approved|approval date)\s*:\s*"), r"\1I-130 approved: "),
    (re.compile(r"(?im)^(\W*)rfe\s*:\s*yes\s*\(?([^)\n]+)\)?\s*$"), r"\1I-130 RFE issued: \2"),
)
# A template with a line for the appointment too: its "scheduled" day is the notice's.
_BIO_APPOINTMENT_LINE = re.compile(r"(?im)^\W*(?:bio(?:metrics?|s)?)\s*(?:appointment|appt)\b")
# The writer speaking of themself: stricter than FIRST_PERSON, since a picture's text often holds a stray "I".
_MINE = re.compile(r"\b(?:my|mine|our|we|i'm|i've)\b|\bi\s+(?:am|was|have|had|got|filed|received|did)\b", re.I)
# Figures with no person in them ("26,428 of 38,077 approvals"), never a case's.
_TOTALS = re.compile(r"\b\d{1,3},\d{3}\b[^\n]{0,60}?\b(?:cases|approvals|applications|petitions)\b", re.I)


def _template(t: str) -> str:
    if not _FAMILY_TEMPLATE.search(t) or NAMES_I485.search(t):
        return t
    for pattern, words in _TEMPLATE_LINES:
        t = pattern.sub(words, t)
    return t


def read_post(text: str, posted: dt.date, kind: str, order: str, partial: bool = False,
              theirs: bool = False) -> dict | None:
    """The merge's fields from one person's post about their own case, or None. kind: 'perm', 'i485' or 'mixed'.
    `partial` also returns the poster's own single step (sound); `theirs` says the caller already knows the post is the
    writer's own (it reports their account updates), so it needs no "my" or "I"."""
    # Spaces tidied within each line, line breaks kept: a timeline's lines are its structure (a date that starts a line
    # owns the step after it, never the one on the line above).
    t = "\n".join(" ".join(line.split()) for line in (text or "").splitlines() if line.strip())
    t = SUPPLEMENT_J.sub("supplement-j", _template(_history_columns(t)))
    if not t or HEARSAY.search(t) or _TOTALS.search(t) and not _MINE.search(t):
        return None
    if SUPPOSING.search(t):
        t = _listed_lines(t)
        if not t:
            return None
    matches = list(DATE_RE.finditer(t))
    settles = {o for m in matches if m.group("num") for o in [_order_of(int(m.group("a")), int(m.group("b")))] if o}
    if len(settles) > 1:
        return None
    post_order = settles.pop() if settles else order
    out: dict[str, str] = {}
    at: dict[str, int] = {}  # where in the post each step's date is written, for a year slip (_year_slip)
    as_receipt: dict[str, bool] = {}  # whether a filing field's day was labelled a receipt (_one_filing)
    spoiled: set[str] = set()  # the spare steps (SPARE_STEPS) given a day that can't be right, or two days
    ranks: dict[str, int] = {}  # how close the words of a step's day so far are to the step (_RANKS)

    def put(field: str, value: str) -> bool:
        if out.get(field, value) != value:
            return False
        out[field] = value
        return True

    before = [_label_before(t, matches, i, kind) for i in range(len(matches))]
    after = [_label_after(t, matches, i, kind) for i in range(len(matches))]
    # Whether the post is written date first is voted by the steps read before Dec 14 2026 only, so naming an I-130,
    # an H-1B or the consulate never changes how the rest of a post is read (a vote they swung put an interview day on
    # biometrics and took a completed biometrics away).
    voted = lambda ts: ts is not None and not all(f in NO_VOTE for f, _d, _v in ts)  # noqa: E731
    date_first = sum(voted(a) for a in after) >= 2 and sum(voted(a) for a in after) > sum(voted(b) for b in before)
    claimed, beside = _beside(t, matches, posted, post_order)
    for i, m in enumerate(matches):
        if i in claimed:
            continue
        if date_first:
            targets, from_after = after[i], True
            # A date inside a line ("PERM approved Jan 5, 2025") keeps the label before it, as a PD label does.
            if targets is None and (_is_pd_label(t, matches, i) or not _starts_line(t, m)):
                targets, from_after = before[i], False
        else:
            # A date that starts its line, its step after it, is never labelled by the line above.
            from_after = bool(after[i] and _starts_line(t, m))
            targets = after[i] if from_after else before[i]
        if not targets:
            continue
        targets = _with_twins(targets, t, m, _is_pd_label(t, matches, i), matches[i - 1].end() if i else 0,
                              matches[i + 1].start() if i + 1 < len(matches) else None)
        read = _from_match(m, post_order)
        if read is None:
            continue
        value, has_year = read
        for field, decision_field, decision in targets:
            v = value if has_year else _with_year(value, field, posted)
            if v is None or not has_year and v > posted.isoformat() and _after_the_list(v, matches, post_order, posted):
                continue
            if field in SPARE_STEPS and (field in spoiled or v < "2000" or v > (posted + dt.timedelta(days=1)).isoformat()[:len(v)]
                                         or out.get(field, v) != v):
                spoiled.add(field)
                out.pop(field, None)
                continue
            if v[:4] < "2000":
                return None
            if len(v) == 10:
                ahead = (dt.date.fromisoformat(v) - posted).days
                if ahead > AHEAD_OK.get(field, 1):
                    return None
            elif v > posted.isoformat()[:7] and field not in AHEAD_OK:
                return None
            if field in RANKED:
                rank = _rank(field, t, matches, i, from_after)
                # The day a biometrics notice was sent is no appointment.
                if field == "biometrics" and len(v) == 10 and v <= posted.isoformat() and (
                        rank == 0 and _BIO_APPOINTMENT_LINE.search(t)
                        or _ACCOUNT_SCHEDULED.search(t[max(0, m.start() - 90):m.start()])):
                    continue
                if out.get(field, v) != v and rank != ranks[field]:
                    if rank < ranks[field]:
                        continue  # the closer day stands
                    del out[field]
                    as_receipt.pop(field, None)
                ranks[field] = max(rank, ranks.get(field, rank)) if field in out else rank
            if field in RECEIPT_FIELDS:
                mine = (v, _says_receipt(t, matches, i, from_after))
                if field in out:
                    have = (out[field], as_receipt.get(field, False))
                    mine = (v, have[1] or mine[1]) if have[0] == v else _one_filing(have, mine)
                    if mine is None:
                        return None
                    if mine[0] != v:
                        continue  # the day already read stands
                    del out[field]
                as_receipt[field] = mine[1]
            if field == "transfer":
                line = t[t.rfind("\n", 0, m.start()) + 1:m.start()]
                if OTHER_MOVED.search(line) and not I485_NAMED.search(line):
                    continue  # "I-765 transferred to Texas": another form's move
                # Two moves in one post ("to the NBC", then "to Newark"): the last is the office that decides.
                if out.get(field, v) != v:
                    v = max(out[field], v)
                    del out[field]
            if not put(field, v):
                return None
            at[field] = i
            if decision_field and not put(decision_field, decision):
                return None

    out = _visa_center(_after_interview({**out, **beside}, t), t)
    # The day an interview was scheduled is the interview only while it's still ahead of the post.
    notice = out.pop("interview_notice", None)
    if notice and "interview" not in out and len(notice) == 10 and dt.date.fromisoformat(notice) > posted:
        out["interview"], at["interview"] = notice, at["interview_notice"]
    elif notice and len(notice) == 10 and dt.date.fromisoformat(notice) <= posted:
        # A past notice day is a step of its own (Dec 22 2026). One out of the case's order was misread, so it alone is
        # dropped: the post's other dates were counted before this step was, and still are.
        if (_earlier(out["i485_receipt"], notice) if "i485_receipt" in out else True) and \
                (_earlier(notice, out["interview"]) if "interview" in out else True) and \
                (_earlier(notice, out["i485_decided"]) if "i485_decided" in out else True):
            out["interview_scheduled"], at["interview_scheduled"] = notice, at["interview_notice"]
    # An interview beside the NVC or a visa, with no I-485 step, is the consulate's ("DQ ..., Interview ..., Visa issued").
    abroad = any(f in out for f in (*CONSULAR_STEPS, "consular_admin_processing")) and not any(f in out for f in ADJUSTMENT_ONLY)
    if abroad and "interview_scheduled" in out:
        out.setdefault("consular_scheduled", out.pop("interview_scheduled"))
        at.setdefault("consular_scheduled", at.pop("interview_scheduled", 0))
    if "interview" in out and abroad:
        day = out.pop("interview")
        if out.setdefault("consular_interview", day) != day:
            return None  # two interview days: something was misread
        at.setdefault("consular_interview", at.pop("interview", 0))

    for m in TODAY.finditer(t):
        start = max(t.rfind(". ", 0, m.start()), t.rfind("! ", 0, m.start()), t.rfind("? ", 0, m.start())) + 1
        sentence = re.split(r"(?<=[.!?])\s", t[start:], maxsplit=1)[0]
        if ASKING.search(sentence) or CONDITIONAL.search(sentence):
            continue
        near = list(TODAY_FORM.finditer(t[max(start, m.start() - 30):m.start()]))
        form = near[-1].group(1).lower().replace(" ", "").replace("-", "") if near else ""
        if form in ("ap",):
            continue
        word = m.group("word").lower()
        if form in ("i485", "485") and word == "approved" and BOTH_PETITIONS.search(t[start:m.start()]):
            out.setdefault("i130_decided", posted.isoformat())
            out.setdefault("i130_decision", "approved")
        field = {"perm": "perm", "i140": "i140", "140": "i140", "i485": "i485", "485": "i485", "gc": "i485",
                 "greencard": "i485", "ead": "ead"}.get(
            form, "perm" if kind == "perm" and word == "certified" or (kind == "perm" and not form) else None)
        if field == "ead":
            out.setdefault("ead", posted.isoformat())
        elif field:
            out.setdefault(f"{field}_decided", posted.isoformat())
            out.setdefault(f"{field}_decision", "denied" if word == "denied" else "approved")

    if kind == "perm" and "perm_decision" not in out:
        for pattern, decision in ((PERM_DENIED, "denied"), (PERM_APPROVED, "approved")):
            hit = pattern.search(t)
            near = _form_before(t[:hit.start()]) if hit else None
            if hit and not (near and near.group(1).lower() != "perm"):
                out["perm_decision"] = decision
                break

    # A work or travel permit dated before the I-485 was filed isn't this filing's: "2 packets filed (AOS & EAD): 04 Jan".
    filed = out.get("i485_receipt", "")
    for permit in ("ead", "ap"):
        if len(filed) == 10 and len(out.get(permit, "")) == 10 and out[permit] < filed:
            del out[permit]
    if _TOOL_DQ.search(t):
        out.pop("nvc_complete", None)
    own = bool(OWN.search(t)) and not ASKING.search(t)
    # A single step may be asked about ("I filed on 3/2, how long?"), so it needs the poster's own words and no relative.
    # Only a DQ day: a bare interview day in such a chat is as often one that was called off.
    said = theirs or FIRST_PERSON.search(t) or kind == "consular" and len(t) <= SHORT_STATEMENT and not _NOT_OWN_DQ.search(t) \
        and {f for f in DATE_KEYS if out.get(f)} == {"nvc_complete"}
    partial = partial and bool(said) and not KIN.search(t)
    own = own or partial
    out = _without_bad_spares(out)
    if not sound(out, posted, own, partial):
        out = _year_slip(out, at, posted)
        if out is None or not sound(out, posted, own, partial):
            return None
    # The steps read before Dec 14 2026 count only when they hold up on their own, as they had to then: a post read only
    # thanks to an I-130's, an H-1B's or the consulate's dates keeps just those (a free-form post's half-read I-485
    # steps would otherwise stand in for the model's whole reading).
    old_part = {k: v for k, v in out.items() if k not in NEW_STEP_FIELDS and k not in NEW_DECISIONS}
    if old_part and len(old_part) < len(out) and not sound(old_part, posted, own, partial):
        out = {k: v for k, v in out.items() if k not in old_part}
        if not sound(out, posted, own, partial):
            return None
    category = _category(t)
    if category:
        out["category"] = category
    premium = _premium(t) if any(f.startswith("i140") for f in out) else None
    if premium:
        out["premium"] = premium
    h1b_premium = _h1b_premium(t) if any(f.startswith("h1b_") for f in out) else None
    if h1b_premium:
        out["h1b_premium"] = h1b_premium
    paper = _paper_premium(t, out)
    if paper:
        out[paper[0]] = paper[1]
    if "i539_filed" in out or "i539_approved" in out:
        kind_ = _i539_kind(t)
        if kind_ == "h4":  # an H-4's I-539 is the H-4 extension's own step
            out = {(k.replace("i539_", "h4_", 1) if k.startswith("i539_") else k): v for k, v in out.items()}
            return out if sound(out, posted, own, partial) else None
        if kind_:
            out["i539_kind"] = kind_
    return out


# The forms people can also share on their own (data/other_forms.json), by that file's ids and visa classes, as a post
# names each. Their posts are bare timelines of one form, so only a post about one of them and no other petition is read,
# with the N-400's reader (every check of a form beside a case) and its fields renamed to the shared ones.
# How a post writes each of the forms read on their own, keyed by scripts/data/other_forms.json's ids and I-129 classes.
_OWN_WORDS = {
    ("i90", None): r"\bi[- ]?90\b",
    ("i131", None): r"\bi[- ]?131\b",
    ("n600", None): r"\bn[- ]?600\b(?!k)",
    ("i601a", None): r"\bi[- ]?601[- ]?a\b|\b601a\b",
    ("i526e", None): r"\bi[- ]?526\s?e\b",
    ("i129", "l1a"): r"\bl[- ]?1a\b",
    ("i129", "l1b"): r"\bl[- ]?1b\b",
    ("i129", "tn"): r"\bTN\b(?=[^\n]{0,30}\b(?:visa|petition|status|extension|i-?129|approv\w*|filed)\b)",
    ("i129", "e12"): r"\be[- ]?[12]\s+(?:visa|petition|status|extension)\b",
    ("i129", "e3"): r"\be[- ]?3\s+(?:visa|petition|status|extension)\b",
    ("i129", "r1"): r"\br[- ]?1\b(?=[^\n]{0,30}\b(?:visa|petition|status|extension|i-?129|approv\w*|filed)\b)",
    ("i129", "h3"): r"\bh[- ]?3\s+(?:visa|petition|status|extension)\b",
}
# The days each form asks (its `dates` there), as the record names them.
with open(Path(__file__).resolve().parent / "data" / "other_forms.json") as _f:
    _OWN_DAYS = {f["id"]: {"form_" + d.removeprefix("after").removesuffix("On").lower() for d in f["dates"]}
                 for f in json.load(_f)["forms"]}
_OWN_ELSEWHERE = re.compile(r"\b(?:i\W?(?:130|140|485|129f|751|539|765|589|730|821d?)|n\W?400|aos|adjust\w*|perm|pwd|opt|stem|h\W?1b?|"
                            r"h\W?4|k\W?1|i\W?(?:601(?![- ]?a)|824|829|290b)|n\W?(?:336|565|600k)|o\W?1[ab]?|daca|tps|asylum|niw|eb\W?[1-5]\w*|advance\s+parole|naturali[sz]\w*|485|ead|eta|rd|pd|fo|ap)\b", re.I)
# An I-131 is as often advance parole beside an I-485: its own form only when the post names a re-entry permit or a refugee
# travel document. A petition's I-129 takes no fingerprints or interview, so a post with them tells of something else.
_OWN_NEEDS = {"i131": re.compile(r"\bre-?entry\b|\brefugee\s+travel\b|\btravel\s+document\b", re.I)}
_OWN_NEVER = {"i129": re.compile(r"\bbio\w*|\bfinger\w*|\binterview\w*", re.I)}
_OWN_FIELDS = {"n400_filed": "form_filed", "n400_biometrics": "form_biometrics", "n400_interview": "form_interview",
               "n400_approved": "form_approved", "n400_denied": "form_denied"}


def own_form(text: str, posted: dt.date, order: str) -> dict | None:
    """One of the forms shared on their own that a post tells the poster's case of: its `form_code`, an I-129's
    `form_class`, and its days; None when the post is about anything else, or can't be told."""
    named = {(code, cls) for (code, cls), words in _OWN_WORDS.items() if re.search(words, text, re.I)}
    if len(named) != 1:
        return None
    code, cls = named.pop()
    words = _OWN_WORDS[code, cls]
    if code in _OWN_NEEDS and not _OWN_NEEDS[code].search(text) or code in _OWN_NEVER and _OWN_NEVER[code].search(text):
        return None
    said = re.sub(words, "N-400", text, flags=re.I)
    if code == "i129":
        said = re.sub(r"\b(?:i[- ]?)?129\b", "petition", said, flags=re.I)
    if _OWN_ELSEWHERE.search(re.sub(r"\bN-400\b", " ", said)):
        return None
    got = read_post(said, posted, "mixed", order, partial=True) or {}
    days = {new: got[old] for old, new in _OWN_FIELDS.items() if got.get(old) and new in _OWN_DAYS[code]}
    if "form_rfe" in _OWN_DAYS[code] and re.search(_RFE, text, re.I):
        asked = read_post(re.sub(words, "I-140", text, flags=re.I), posted, "mixed", order, partial=True) or {}
        if asked.get("i140_rfe_issued"):
            days["form_rfe"] = asked["i140_rfe_issued"]
    if not days:
        return None
    return {"form_code": code, **({"form_class": cls} if cls else {}), **days}

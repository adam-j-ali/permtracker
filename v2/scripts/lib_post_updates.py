"""The account updates a person's own post reports: a silent update or a code, each with the day it happened and the form
it's on when the post says. lib_post_dates reads a case's steps; this reads what moves between them.

`read_updates` gives [{"on": "YYYY-MM-DD", "form": "I-485" or None, "code": "FTA0" or None}], oldest first, and never
invents a day: a count with no days ("5 silent updates"), a weekday name, a plan, a question, somebody else's case and a
general explanation give nothing. A day is read only when it sits right against the update's words (or the other way
round, "11/3: silent update"), from "today" and "yesterday" against the day the post was written, or from the account's
own JSON."""
from __future__ import annotations

import datetime as dt
import re
from pathlib import Path
from zoneinfo import ZoneInfo

import lib_post_dates as pd
import lib_reported_cases as rc

#: The codes people's accounts show, the one list the site keeps (src/lib/uscis/accountCodes.ts).
_CODES_FILE = Path(__file__).resolve().parent.parent / "src" / "lib" / "uscis" / "accountCodes.ts"
OBSERVED = tuple(re.findall(r'"([A-Z0-9]+)"', _CODES_FILE.read_text().split("OBSERVED_CODES = [")[1].split("]")[0]))
# Codes that can't be a word or an abbreviation of something else. The rest (SA, II, BB ...) count only beside one of
# these or the word "code", written in capitals.
STRONG = ("FTA0", "FTA1", "FT0", "H008", "IAF", "IKA", "IK1", "IMAG", "FKB", "AS002", "AS016", "QB1", "EW1", "MBC", "AMAM")
WEAK = tuple(c for c in OBSERVED if c not in STRONG)

# A day with no year is its latest one before the post: people list a case's updates back to its filing, months before.
# Short of a year, so a day is never taken for the same day last year.
YEARLESS_DAYS = 300
MAX_UPDATES = 40   # more than this in one post is a list of other people's, never one person's own
FILLER_MAX = 48    # characters that may sit between an update's words and its day
TZ = ZoneInfo("America/New_York")

SILENT_WORDS = (r"silent(?:ly)?[\s-]*(?:case[\s-]*|status[\s-]*|account[\s-]*)?updat\w*|soft[\s-]*(?:touch\w*|updat\w*|lud|lob)"
                r"|ghost[\s-]*updat\w*|(?-i:\bSU(?:'?s)?\b)|(?-i:\bLUD\b)|(?:\bsu\b)(?=\s*(?:on|:|-)?\s*\d)"
                r"|api[\s-]*(?:was\s+|got\s+|has\s+)?(?:updat|chang|mov)\w*|(?:time[\s-]?stamps?|updated[\s-]?at(?:[\s-]?time[\s-]?stamp)?)"
                r"(?:\s+(?:was\s+|has\s+|got\s+)?(?:updat|chang|mov)\w*)?")
_STRONG_PAT = (r"FTA\s*-?\s*(?:0|O|zero)(?![\w])|FTO(?!\w)|FTA\s*-?\s*1(?![\w])|FT\s*0(?!\w)|H\s?008(?!\w)|"
               + "|".join(c for c in STRONG if c not in ("FTA0", "FTA1", "FT0", "H008")))
MENTION = re.compile(rf"(?<![\w/])(?:(?P<silent>{SILENT_WORDS})|(?P<code>(?:{_STRONG_PAT})(?:s\b)?)"
                     rf"|(?P<weak>(?-i:{'|'.join(WEAK)}))(?![\w/]))", re.I)
_ANY_STRONG = re.compile(rf"(?<!\w)(?:{_STRONG_PAT})|\bcodes?\b|\bevent\s*code", re.I)
RELATIVE_DAY = re.compile(r"\b(?:(?P<yesterday>yesterday)|today|tonight|this\s+morning|just\s+now)\b", re.I)

# Who the sentence is about, or whether it happened at all. Read in the words before an update's own, in its clause.
_UNSURE = re.compile(r"\b(?:if|when|whenever|will|would|might|could|should|may\s+(?:be|get|see)|hope\w*|expect\w*|predict\w*|"
                     r"wait\w*\s+for|looking\s+for|no|not|never|without|nothing|none|haven'?t|hasn'?t|didn'?t|don'?t|"
                     r"any(?:\s?one|\s?body)?|some(?:one|body)|a\s?lot\s+of|p[eo]{2}ple|others|everyone|many|folks|they|he|she|you|your|who)\b", re.I)
_SINCE = re.compile(r"\b(?:since|after|before|until|till|from|by)\s*$", re.I)
_WAS_FROM = re.compile(r"\bwas\s+from\b", re.I)
_QUESTION_AT = re.compile(r"(?:^|[,;:\-–—]\s*|\b(?:and|but|so)\s+)(?=(?:what|is|are|does|do|did|has|have|any|anyone|how|can|"
                          r"could|should|will|would|when|why|which)\b)", re.I)
_OPENS_QUESTION = re.compile(r"^\W*(?:did|does|do|has|have|is|are|any(?:one|body)?|can|could|how|what|when|why|should|will|"
                             r"would|which)\b", re.I)
_CLAUSE_BREAK = re.compile(r"[,;()]|\b(?:and|but|then|so|while)\b", re.I)
_RELATIVE = re.compile(r"\b(?:wife|husband|spouse|partner|fianc[eé]e?|derivative|dependent|son|daughter|kids?|child(?:ren)?|"
                       r"mom|mum|mother|dad|father|parents?|brother|sister)(?:'s)?\b", re.I)
_FRIEND = re.compile(r"\b(?:friend|colleague|co-?worker|cousin)(?:'s|s)?\b", re.I)
_MINE_TOO = re.compile(r"\b(?:mine|both|me\s+and|and\s+(?:i|me|mine)|my\s+(?:case|485|i-?485)|we\s+(?:both\s+)?got)\b", re.I)
_RELATIVE_HEADING = re.compile(r"^\W*(?:my\s+)?(?:wife|husband|spouse|derivative|dependent|son|daughter|friend|colleague)(?:'s)?(?:\s+(?:case|timeline))?\s*[:\-–]*\s*$", re.I)
_OWN_HEADING = re.compile(r"^\W*(?:me|mine|myself|primary|my\s+case)\b\s*[:\-–]*\s*$", re.I)
# Somewhere else's account or case: the consulate's and DOL's own pages say "updated" too.
_ELSEWHERE = re.compile(r"\b(?:ceac|221\s*\(?g|consulat\w*|embassy|nvc|dol|flag|perm|pwd|lca)\b", re.I)
_PROTECTED = re.compile(r"\b(?:asylum|i[- ]?589|tps|daca|i[- ]?821d?)\b", re.I)
# A form with no track, whose updates aren't a green card case's.
_OTHER_FORM = re.compile(r"\b(?:i[- ]?(?:539|129f?|751|90|730|829|824|601a?|290b)|n[- ]?(?:400|600|565)|h[- ]?1b?|h[- ]?4|"
                         r"l[- ]?[12]|o[- ]?1[ab]?|opt|stem|naturali[sz]\w*|citizenship)\b", re.I)
# A post that's about one of those and names none of these is about the other form only.
_GREEN_CARD = re.compile(r"\b(?:i[- ]?)?485j?\b|\b(?:aos|i[- ]?140|i[- ]?130|eb[- ]?[1-5]\w*|niw|green\s*card|gc|adjust\w*|"
                         r"priority\s+date|interfil\w*|concurrent\w*)\b", re.I)
_FORMS = (("I-485J", r"(?:i[- ]?)?485[- ]?j\b|supp(?:lement)?[- ]?j\b"), ("I-485", r"(?:i[- ]?)?485(?!\s*j)\b|\baos\b"),
          ("I-140", r"\bi[- ]?140\b|\b140\b(?!\s*days)"), ("I-130", r"\bi[- ]?130\b"),
          ("I-765", r"\bi[- ]?765\b|\b765\b|\bead\b|\bwork\s+permit\b|\bcombo\s+card\b"),
          ("I-131", r"\bi[- ]?131\b|\b131\b|(?-i:\bAP\b)|\badvance\s+parole\b"))
FORM = re.compile("|".join(f"(?P<f{i}>{p})" for i, (_n, p) in enumerate(_FORMS)), re.I)

_CODE_WORDS = "|".join(OBSERVED)
# What may sit between an update's words and its day.
_FILLER = re.compile(
    r"^(?:[\s:;,.=()\[\]{}<>*~#|/+&'\"_\-–—]|\b(?:on|date[sd]?|at|was|were|is|got|gotten|get|received|receiving|had|have|having|"
    r"again|also|too|a|an|the|my|our|for|of|in|and|new|another|one|i|we|just|saw|see|seen|noticed|there|x\s*\d+|\d+\s*x|"
    r"times?|twice|all|both|last|j|two|three|four|five|couple|when|including|along|with|background|check|only|and|primary|principal|main|appl|applicant|spouse|derivatives?|dependents?|cases|me|"
    r"evening|morning|night|afternoon|system|generated|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?![\d/.])|updates?|updated|status|case|notification|silent|soft|su'?s?|sus|api|time\s?stamps?|updated\s?at|"
    r"\d(?:st|nd|rd|th)|first|second|third|fourth|fifth|latest|recent|newest|code|event|form|i[- ]?485j?|485|i[- ]?140|140|"
    r"i[- ]?765|765|i[- ]?131|131|i[- ]?130|130|ead|ap|aos|combo|today|tonight|yesterday|now|" + _CODE_WORDS + r"|FTAO|FT\s?0)\b)*$", re.I)
# A note in brackets inside a list of days ("11/4 (both), 11/16").
_ASIDE = re.compile(r"\([^()]{0,60}\)")
# A day that's somebody else's, said right after it ("04/20 on spouse's case").
_THEIRS_AFTER = re.compile(r"^\s*(?:\(|on|for|to|-|:)?\s*(?:my\s+|the\s+)?(?:wife|husband|spouse|derivative|dependent|son|daughter)"
                           r"(?:'s)?(?!\s*(?:and|&|\+)\s*(?:i\b|me\b|mine\b))", re.I)
# What says a post's case is at the I-485 stage, though the petition is what it names.
_ADJUSTMENT_NEWS = re.compile(r"\bbio(?:metrics?|s)?\b|\binterview\w*|\bfield\s+office\b|(?-i:\bFO\b)|\btransferr\w*", re.I)
# What may sit between two days of one list.
_LIST_SEP = re.compile(r"^\s*(?:[,;&+/|]|\band\b|\bthen\b)?\s*(?:\band\b|\bthen\b|\balso\b|\bagain\b|\bon\b)?\s*$", re.I)


class _Day:
    """A day written in a sentence: where, and what it is."""

    def __init__(self, start: int, end: int, day: str):
        self.start, self.end, self.day, self.used = start, end, day, False


def _day_of(m: re.Match, posted: dt.date, order: str) -> str | None:
    """A written day as ISO, or None: a month alone, a day that reads both ways in an unsettled chat, one after the
    post, or a day with no year more than YEARLESS_DAYS back."""
    read = pd._from_match(m, order)
    if m["mdy"] and not m["mdyy"] and not m["msuf"]:
        # "Aug 26" beside an update is a day, never August 2026.
        read = (f"{pd._month(m['mn']):02d}-{int(m['md']):02d}", False)
    if read is None:
        return None
    value, has_year = read
    if has_year:
        if len(value) != 10:
            return None
    else:
        month, day = (int(x) for x in value.split("-"))
        value = None
        for year in (posted.year, posted.year - 1):
            try:
                d = dt.date(year, month, day)
            except ValueError:
                continue
            if 0 <= (posted - d).days <= YEARLESS_DAYS:
                value = d.isoformat()
                break
    return value if value and rc.UPDATES_FROM <= value <= posted.isoformat() else None


def _days_in(sentence: str, posted: dt.date, order: str) -> list[_Day]:
    out = []
    for m in pd.DATE_RE.finditer(sentence):
        if day := _day_of(m, posted, order):
            out.append(_Day(m.start(), m.end(), day))
    for m in RELATIVE_DAY.finditer(sentence):
        out.append(_Day(m.start(), m.end(), (posted - dt.timedelta(days=1 if m["yesterday"] else 0)).isoformat()))
    return sorted(out, key=lambda d: d.start)


def _code_of(m: re.Match) -> str | None:
    if m["silent"]:
        return None
    word = re.sub(r"[\s-]", "", (m["code"] or m["weak"]).upper())
    if word.endswith("S") and word[:-1] in OBSERVED:
        word = word[:-1]
    return {"FTAO": "FTA0", "FTO": "FTA0", "FTAZERO": "FTA0"}.get(word, word)


def _fits(gap: str) -> bool:
    """Whether only words that leave a day an update's own sit between them: never a relative's name without the
    writer's beside it ("on derivative 6/1")."""
    theirs = _RELATIVE.search(gap) and not re.search(r"\b(?:primary|principal|main|both|me|mine)\b", gap, re.I)
    gap = _WAS_FROM.sub("was", gap)  # "the last one was from 11/3" names its day; "from 11/3" opens a stretch
    return len(gap) <= FILLER_MAX and bool(_FILLER.match(gap)) and not _SINCE.search(gap) and not theirs


def _steps_in(sentence: str) -> list[tuple[int, int]]:
    """Where a sentence names a step of its own (an approval, biometrics, a filing): a day beside one is the step's."""
    return [m.span() for m in pd.LABEL_RE.finditer(sentence) if m.lastgroup != "event"]


def _labelled(sentence: str, day: _Day, steps: list[tuple[int, int]]) -> bool:
    """Whether a step's words sit right before a day ("biometrics 10/4")."""
    return any(end <= day.start and _fits(sentence[end:day.start]) for _s, end in steps)


def _labels_after(sentence: str, day: _Day, steps: list[tuple[int, int]]) -> bool:
    """Whether a step's words come right after a day ("11/18 approved")."""
    # A step in brackets is a note on the day ("9/15 (transfer)"), not what the day is.
    return any(start >= day.end and "(" not in sentence[day.end:start] and _fits(sentence[day.end:start]) for start, _e in steps)


def _run(sentence: str, days: list[_Day], first: int, steps: list[tuple[int, int]]) -> list[_Day]:
    """A day and the ones listed after it ("SU 11/3, 11/18 and 12/2")."""
    out = [days[first]]
    for d in days[first + 1:]:
        gap = _ASIDE.sub(lambda a: a[0] if _RELATIVE.search(a[0]) and not _MINE_TOO.search(a[0]) else " ", sentence[out[-1].end:d.start])
        if d.used or not _LIST_SEP.match(gap) or _labels_after(sentence, d, steps):
            break
        out.append(d)
    return out


def _linked(sentence: str, mentions: list[re.Match], days: list[_Day], date_first: bool) -> list[tuple[re.Match, list[_Day]]]:
    """Each update's words with the days that are theirs. A line that opens with a day reads day first ("11/3 SU,
    11/18 FTA0"); any other reads the words first, then whatever days nobody took."""
    steps = _steps_in(sentence)
    got: dict[int, list[_Day]] = {}

    def forward(i: int, m: re.Match) -> None:
        for k, d in enumerate(days):
            if d.start >= m.end():
                if _fits(sentence[m.end():d.start]):
                    got[i] = _run(sentence, days, k, steps)
                    for x in got[i]:
                        x.used = True
                return

    def backward(i: int, m: re.Match) -> None:
        for d in reversed(days):
            if d.end <= m.start():
                if _fits(sentence[d.end:m.start()]) and not (not date_first and (d.used or _labelled(sentence, d, steps))):
                    got[i] = [d]
                    d.used = True
                return

    if not date_first:
        for i, m in enumerate(mentions):
            forward(i, m)
    for i, m in enumerate(mentions):
        if i not in got:
            backward(i, m)
    # Two updates named together share a day ("FTA0 and SU on 10/4", "SU/FTA0 10/4").
    for i in range(len(mentions) - 2, -1, -1):
        if i not in got and i + 1 in got and _fits(sentence[mentions[i].end():mentions[i + 1].start()]):
            got[i] = got[i + 1]
    for i in range(1, len(mentions)):
        if i not in got and i - 1 in got and re.fullmatch(r"\s*(?:[/+&:=(\-–]|and)?\s*", sentence[mentions[i - 1].end():mentions[i].start()], re.I):
            got[i] = got[i - 1]
    return [(m, [d for d in got[i] if not _THEIRS_AFTER.match(sentence[d.end:]) or _MINE_TOO.search(sentence)])
            for i, m in enumerate(mentions) if i in got]


def _forms_named(text: str) -> list[tuple[int, str]]:
    return [(m.start(), _FORMS[int(m.lastgroup[1:])][0]) for m in FORM.finditer(text)]


def _forms_for(sentence: str, m: re.Match, days: list[_Day], post_forms: list[str], kind: str) -> list[str | None] | None:
    """The form or forms an update is on; [None] when the post doesn't settle it, None when it's another form's."""
    lo, hi = min(m.start(), *(d.start for d in days)), max(m.end(), *(d.end for d in days))
    before = sentence[max(0, lo - 24):lo]
    before = before[max(before.rfind(c) for c in ",;.") + 1:]
    # A form after the day is its own only when the words say so ("11/3 on my EAD"), never the next item of a list.
    after = re.match(r"\s*(?:on|for|of)\s+(?:both\s+)?(?:my\s+|the\s+|our\s+)?(?:form\s+)?[\w/&+ -]{0,24}", sentence[hi:], re.I)
    span = before + sentence[lo:hi] + (after[0] if after else "")
    named = list(dict.fromkeys(f for _p, f in _forms_named(span)))
    if _OTHER_FORM.search(before + sentence[lo:hi]) and not named:
        return None
    if not named:
        # The supplement is named beside all sorts of news: it's an update's form only when it sits against it.
        named = list(dict.fromkeys(f for _p, f in _forms_named(sentence) if f != "I-485J"))
        if len(named) != 1:
            named = []
        if _OTHER_FORM.search(sentence) and not named:
            return None
    if named:
        return named
    if len(post_forms) == 1:
        return list(post_forms)
    return ["I-485"] if not post_forms and kind == "i485" else [None]


_LEAD = re.compile(r"[\s*\-\u2022>#_~|]*")  # what may come before a day that starts its line: bullets, bold, a table's bar


def _sentences(text: str):
    """(sentence, starts its line with a day) for each sentence that may state the writer's own updates."""
    relative_section = False
    for line in text.split("\n"):
        line = " ".join(line.split())
        if not line:
            relative_section = False
            continue
        if _RELATIVE_HEADING.match(line):
            relative_section = True
            continue
        if _OWN_HEADING.match(line):
            relative_section = False
            continue
        if relative_section:
            continue
        for s in re.split(r"(?<=[.!?])\s+", line):
            if s.rstrip().endswith("?"):
                cut = [q.start() for q in _QUESTION_AT.finditer(s) if q.start() > 0]
                s = s[:cut[-1]] if cut else ""
            elif _OPENS_QUESTION.match(s) and not re.search(r"\bi\b|\bmy\b|\bgot\b", s, re.I):
                continue
            if s:
                lead = _LEAD.match(s).end()
                yield s, bool(pd.DATE_RE.match(s, lead))


def _unsure(sentence: str, m: re.Match) -> bool:
    """Whether the words before an update, in its own clause, say it isn't the writer's or didn't happen."""
    before = sentence[:m.start()]
    breaks = [b.end() for b in _CLAUSE_BREAK.finditer(before)]
    clause = before[breaks[-1]:] if breaks else before
    if _UNSURE.search(clause) or ((_RELATIVE.search(clause) or pd.HEARSAY.search(clause)) and not _MINE_TOO.search(sentence)):
        return True
    return bool(re.search(r"\b(?:no|not|never|without|haven'?t|hasn'?t|didn'?t)\b[^,;.]{0,20}$", before, re.I))


_STAMP = re.compile(r"\b20\d\d-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z\b|[+-]\d\d:?\d\d)?")
_MONTH_COMMA = re.compile(rf"\b({pd.MON}),(?=\d{{1,2}}\b)(\d{{1,2}})", re.I)


# The account's answer gives "updatedAt" as a day in UTC beside the exact stamp: an evening's update reads a day late.
_BARE_UPDATED = re.compile(r"[\"']?updatedAt[\"']?\s*:\s*[\"']?20\d\d-\d\d-\d\d(?![\dT])[\"']?")


def _without_bare_updated(text: str) -> str:
    return _BARE_UPDATED.sub(" ", text) if "updatedAtTimestamp" in text else text


_ONE_FOR_I = re.compile(r"(?<![\d/.-])1-(485J?|765|131|130|140)\b")


_CLOCK = re.compile(r"\b\d{1,2}(?::\d\d){1,2}(?!\d)(?:\s?[ap]\.?m\.?(?![a-z]))?|\b\d{1,2}\s?[ap]m\b", re.I)
_GLUED_MONTH = re.compile(rf"\b({pd.MON})(?=\d{{1,2}}(?:st|nd|rd|th)?\b)", re.I)
_SHARED_MONTH = re.compile(rf"\b(\d{{1,2}}(?:st|nd|rd|th))\s*(and|&|,)\s*(\d{{1,2}}(?:st|nd|rd|th))\s+({pd.MON})\b", re.I)
_HEADING_OVER_DAYS = re.compile(r"\b((?:updates?|SU'?s?)\s*:)\s*\n\s*(?=\S)", re.I)


def _as_days(text: str) -> str:
    """The same words with each day written one way: no clock times, "may22" as "may 22", "16th and 18th Nov" as two
    days, and a list of days brought up beside its heading."""
    text = _GLUED_MONTH.sub(r"\1 ", _CLOCK.sub(" ", text))
    text = _SHARED_MONTH.sub(r"\1 \4 \2 \3 \4", text)
    return _HEADING_OVER_DAYS.sub(r"\1 ", text)


def from_text(text: str, posted: dt.date, kind: str, order: str) -> list[dict]:
    """The updates a post's own words report."""
    # A stamp copied from the account's answer is its Eastern day; "Nov,30" is "Nov 30".
    text = _STAMP.sub(lambda m: _eastern(m[0]) or m[0], text or "")
    text = _MONTH_COMMA.sub(r"\1 \2", text)
    text = _without_bare_updated(text)
    text = _ONE_FOR_I.sub(r"I-\1", text)
    text = _as_days(text)
    # A post that tells a friend's case and never says "I". Family members are read sentence by sentence: a template
    # post names its dependents and says nothing of itself.
    if _FRIEND.search(text) and not (_MINE_TOO.search(text) or re.search(r"\b(?:i|mine)\b", text, re.I)):
        return []
    green = bool(_GREEN_CARD.search(text))
    if _PROTECTED.search(text) and not green:
        return []
    if _OTHER_FORM.search(text) and not green:
        return []
    if kind == "consular" and not FORM.search(text):
        return []
    settles = {o for m in pd.DATE_RE.finditer(text) if m.group("num")
               for o in [pd._order_of(int(m.group("a")), int(m.group("b")))] if o}
    if len(settles) > 1:
        return []
    order = settles.pop() if settles else order
    named = list(dict.fromkeys(f for _p, f in _forms_named(text)))
    # The supplement is named beside all sorts of news; the case is the I-485's. So is a case with biometrics or an
    # interview that names only the petition.
    post_forms = list(dict.fromkeys("I-485" if f == "I-485J" or f == "I-140" and _ADJUSTMENT_NEWS.search(text) else f
                                    for f in named))
    # A permit named elsewhere in a post says nothing about which case moved: only said at the update is it that form's.
    post_forms = [f for f in post_forms if f not in ("I-765", "I-131")]
    weak_ok = bool(_ANY_STRONG.search(text))
    out = []
    for sentence, date_first in _sentences(text):
        mentions = [m for m in MENTION.finditer(sentence) if not m["weak"] or weak_ok]
        if not mentions or _ELSEWHERE.search(sentence) and not _forms_named(sentence):
            continue
        mentions = [m for m in mentions if not _unsure(sentence, m)]
        days = _days_in(sentence, posted, order)
        if not mentions or not days:
            continue
        for m, its in _linked(sentence, mentions, days, date_first):
            clause = sentence[max(0, m.start() - 24):m.end() + 24]
            if _PROTECTED.search(clause):
                continue
            if not its:
                continue
            forms = _forms_for(sentence, m, its, post_forms, kind)
            for form in forms or []:
                if form in ("I-765", "I-131") and not green:
                    continue  # a student's or an H-4's permit is no step of a green card case
                out += [{"on": d.day, "form": form, "code": _code_of(m)} for d in its]
    return out


# The account's own answer, pasted or read off a screenshot.
_JSON_CODE = re.compile(r"[\"']?eventCode[\"']?\s*[:=]\s*[\"']?([A-Z][A-Z0-9]{1,5})\b")
_JSON_EVENT_DAY = re.compile(r"[\"']?(?:eventDateTime|eventTimestamp|createdAtTimestamp|createdAt|generationDate)[\"']?"
                             r"\s*[:=]\s*[\"']?(20\d\d-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?)")
_JSON_UPDATED = re.compile(r"[\"']?updatedAt(?:Timestamp)?[\"']?\s*[:=]\s*[\"']?(20\d\d-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?)")
_JSON_FORM = re.compile(r"[\"']?formType[\"']?\s*[:=]\s*[\"']?I-?(485J?|140|765|131|130)\b")
_JSON_OBJECT = re.compile(r"\{[^{}]*\}")


def _eastern(stamp: str) -> str | None:
    """A stamp's day in New York; a day alone stays that day."""
    try:
        if "T" not in stamp:
            return dt.date.fromisoformat(stamp).isoformat()
        t = dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return None
    return t.astimezone(TZ).date().isoformat() if t.tzinfo else t.date().isoformat()


def from_account(text: str, posted: dt.date) -> list[dict]:
    """The updates in an account's own answer: each event's code and day, and, when USCIS moved the case's "updated"
    stamp past its newest event or notice, that day as a silent update (convex/lib/uscisAccountReads.ts movedPastUpdates)."""
    if not text or "eventCode" not in text:
        return []
    forms = set(_JSON_FORM.findall(text))
    if len(forms) > 1:
        return []  # two cases pasted together: whose event is whose can't be told
    form = f"I-{forms.pop()}" if forms else None
    codes = list(_JSON_CODE.finditer(text))
    events, newest, inside = [], [], []
    objects = [o for o in _JSON_OBJECT.finditer(text) if _JSON_CODE.search(o[0])]
    for i, m in enumerate(codes):
        obj = next((o for o in objects if o.start() <= m.start() < o.end()), None)
        if obj:
            part = obj[0]
            inside.append(obj.span())
        else:  # read off a screenshot, braces lost: up to the next event
            part = text[m.start():codes[i + 1].start() if i + 1 < len(codes) else m.start() + 300]
        found = _JSON_EVENT_DAY.search(part)
        day = _eastern(found[1]) if found else None
        if day and rc.UPDATES_FROM <= day <= posted.isoformat():
            events.append({"on": day, "form": form, "code": m[1]})
            newest.append(day)
    for m in _JSON_EVENT_DAY.finditer(text):
        if day := _eastern(m[1]):
            newest.append(day)
    moved = []
    for m in _JSON_UPDATED.finditer(_without_bare_updated(text)):
        if not any(a <= m.start() < b for a, b in inside) and (day := _eastern(m[1])):
            moved.append(day)
    if events and moved and (last := max(moved)) > max(newest) and last <= posted.isoformat():
        events.append({"on": last, "form": form, "code": None})
    return events


def read_updates(text: str, posted: dt.date, kind: str, order: str) -> list[dict]:
    """Every update a post reports, one a day for each form and code, oldest first; none when it lists so many that they
    can't all be the writer's own. `kind` and `order` as for lib_post_dates.read_post."""
    text = text or ""
    if not names_update(text) or pd.about_asylum(text):
        return []
    found = from_account(text, posted) + from_text(_JSON_OBJECT.sub(" ", text), posted, kind, order)
    out = rc.union_updates(found)
    return out if len(out) <= MAX_UPDATES else []


def names_update(text: str) -> bool:
    """Whether a post names an update at all: the cheap check before the rest."""
    return "eventCode" in text or bool(MENTION.search(text))

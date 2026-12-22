"""A shared timeline sheet that lists each person's forms one per row, saved as a PDF from Google Sheets, read into the
merge's own records (scripts/lib_reported_cases.py).

Some support groups keep their members' USCIS cases in one sheet: a person's I-130, I-485, I-765 and I-131 each take a
row, with that form's filing day (under "Priority Date"), biometrics, RFE, interview notice, interview, approval and
card, and a thick line under the person's last row. The group shares it as a PDF, so this reads the PDF's own grid:
the columns from the rules drawn between them, the rows from the cell borders, a person from one thick line to the
next. A block holding a second I-130 or I-485 is a second person (a couple who are both a citizen's parents).

WHAT IS KEPT, AND WHAT NEVER IS. Each form's dates, the case's category and the office, nothing else. The name column is
never read into a row; the interviewer, what was said at the interview, the API notes, military service and country
columns are never read at all; the category and RFE cells are read for their category and dates in memory and never
written. A person is numbered in the sheet's order, so nothing that names anyone becomes a key.

HOW A CELL READS. A whole cell is a date (4/11/26, 9/3/2026), a month ("March 2021", "May-25", the sheet's own
month-and-year format), or nothing. A few shapes with words read too, each held by a test: "Approved 08/19/25", a
re-filed form's new day, a rescheduled interview's new day, two dates joined by "and" (the first: two biometrics, two
work permits), an RFE's day and its answer's. Anything else shaped like a date is left out and counted, never
guessed: a day with no year, a typo ("0911/25"), a date beside words no rule reads ("intent to deny"). A date after the
day the sheet was saved is left out. So is one of two dates out of order (an I-485 filed after its own interview): the
one another of the person's rows also gives stands (the I-130's row repeats the joint interview, a concurrent filing's
forms share a filing day), and when neither or both are backed, both go, since nothing says which one is wrong.

THE CASE'S BASIS. The category column words it many ways ("Marriage to citizen", "K1 Marriage", "EB2-NIW", "H1b to
EB2"). An employment category is that category; family words or a person's own I-130 make it "Family"; both together,
or neither, leave the basis "unclear", which the figures count in neither group (lib_reported_summary.case_basis). A
naturalization (N-400) isn't a green card case, and another basis (the Cuban Adjustment Act) is neither group: both are
left out, counted by why.
"""
from __future__ import annotations

import re

from lib_reported_cases import family_line_in_words

# --- Cells ---------------------------------------------------------------------------------------------------------

_MONTHS = {"jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4, "may": 5,
           "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
           "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12}
_MONTH_WORD = "|".join(sorted(_MONTHS, key=len, reverse=True))
# A day as the sheet types it, never inside a longer run of digits and slashes ("0911/25" and "06/05/0207" are not days).
_DAY = r"(?<![\d/])(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})(?![\d/])"
# A month: "March 2022", "Sept 2025", or the sheet's month-and-year format "Apr-25".
_MONTH_YEAR = rf"\b({_MONTH_WORD})\.?,?\s+(\d{{4}})\b"
_MON_YY = rf"\b({_MONTH_WORD})-(\d{{2}})\b"
_TOKEN = re.compile(rf"{_DAY}|{_MONTH_YEAR}|{_MON_YY}", re.I)


def _norm(text: str | None) -> str:
    return " ".join((text or "").split())


def _year(y: str) -> int | None:
    n = int(y) + 2000 if len(y) == 2 else int(y)
    return n if 2000 <= n <= 2099 else None


def _value(m: re.Match) -> str | None:
    """A date token's value: YYYY-MM-DD for a day, YYYY-MM for a month, None for one that can't be (2/30/25)."""
    import datetime as dt
    if m.group(1):
        y = _year(m.group(3))
        if y is None:
            return None
        try:
            return dt.date(y, int(m.group(1)), int(m.group(2))).isoformat()
        except ValueError:
            return None
    word, y = (m.group(4), m.group(5)) if m.group(4) else (m.group(6), m.group(7))
    year = _year(y)
    return f"{year:04d}-{_MONTHS[word.lower()]:02d}" if year else None


def dates_in(text: str | None) -> list[tuple[int, int, str]]:
    """Every whole date a cell writes, in order, as (start, end, value). A day without a year is none."""
    out = []
    for m in _TOKEN.finditer(_norm(text)):
        v = _value(m)
        if v:
            out.append((m.start(), m.end(), v))
    return out


def read_date(text: str | None) -> str | None:
    """The cell's date when the whole cell is one, else None."""
    t = _norm(text)
    found = dates_in(t)
    return found[0][2] if len(found) == 1 and found[0][0] == 0 and found[0][1] == len(t) else None


def _two_joined(t: str) -> str | None:
    """"X and Y": the first."""
    found = dates_in(t)
    if len(found) == 2 and found[0][0] == 0 and found[1][1] == len(t) and t[found[0][1]:found[1][0]].strip().lower() == "and":
        return found[0][2]
    return None


def read_first(text: str | None) -> str | None:
    """A whole date, or the first of two joined by "and" (a first biometrics and a second, a first notice and a second)."""
    t = _norm(text)
    return read_date(t) or _two_joined(t)


read_biometrics = read_first


def read_filed(text: str | None) -> str | None:
    """The form's filing day: a whole date, the re-filing of one turned back, a date with a note in brackets beside it,
    or the first of two filings joined by "and"."""
    t = _norm(text)
    whole = read_first(t)
    if whole:
        return whole
    found = dates_in(t)
    refiled = re.search(r"\bre-?\s?(filed|applied)\b", t, re.I)
    if refiled:
        after = [v for s, _e, v in found if s > refiled.start()]
        return after[0] if after else None
    if found and found[0][0] == 0 and re.fullmatch(r"\s*\(.*\)\s*", t[found[0][1]:]):
        return found[0][2]
    return None


def read_interview(text: str | None) -> str | None:
    """The interview that was held: a whole date, or a rescheduled interview's new day. One still to be rescheduled
    has none."""
    t = _norm(text)
    whole = read_date(t)
    if whole:
        return whole
    if re.search(r"\b(will be|to be)\s+re-?scheduled", t, re.I) or not re.search(r"cancel", t, re.I):
        return None
    for cue in (r"re-?scheduled(?:\s+again)?(?:\s+(?:for|to))?\s+$", r"\binterview on\s+$"):
        for s, _e, v in dates_in(t):
            if re.search(cue, t[:s], re.I):
                return v
    return None


def read_approval(text: str | None) -> tuple[str | None, str | None]:
    """(the decision, its day) from the approval column: a date is an approval on that day, "pending" is pending, and
    "Approved" with or without a day is an approval. Words no rule reads ("intent to deny") give nothing."""
    t = _norm(text)
    low = t.lower()
    if not t:
        return None, None
    if re.fullmatch(r"pending\.?", low):
        return "pending", None
    first = read_first(t)
    if first:
        return "approved", first
    found = dates_in(t)
    m = re.fullmatch(r"approved(?:\s+ead)?\s+(.+)", t, re.I)
    if m and read_date(m.group(1)):
        return "approved", read_date(m.group(1))
    if found and found[0][0] == 0 and re.match(r"\s+approved\b", t[found[0][1]:], re.I):
        return "approved", found[0][2]
    if re.match(r"approved\b", low) and not found:
        return "approved", None
    return None, None


def read_card(text: str | None) -> str | None:
    """The day the card arrived: a whole date, "Received 10/29/26" or "05/29/26 card received"."""
    t = _norm(text)
    whole = read_date(t)
    if whole:
        return whole
    m = re.fullmatch(r"received\s+(.+)", t, re.I) or re.fullmatch(r"(.+?)\s+card received", t, re.I)
    return read_date(m.group(1)) if m else None


def _before(a: str, b: str) -> bool:
    """a is earlier than b: by the day when both give one, by the month when either gives only a month."""
    n = 10 if len(a) == 10 and len(b) == 10 else 7
    return a[:n] < b[:n]


def read_rfe(text: str | None) -> tuple[str | None, str | None]:
    """(the day an RFE came, the day it was answered) from the RFE column's words. A cell is read only when it names an
    RFE, starts with "Yes" or starts with a date; a date after "responded", "response" or "replied" is the answer, one
    after a denial, a motion, a re-opening or a court is something else, and the first other date is the request.
    "Responded same day" answers on the request's day. An answer before its request is left out."""
    t = _norm(text)
    low = t.lower()
    found = dates_in(t)
    if not found or not ("rfe" in low or low.startswith("yes") or found[0][0] == 0):
        return None, None
    issued = answered = None
    prev = 0
    for i, (s, e, v) in enumerate(found):
        lead = re.split(r"[.;]\s", t[prev:s])[-1].lower()
        tail = t[e:found[i + 1][0] if i + 1 < len(found) else len(t)].lower()
        prev = e
        if re.search(r"respon|repl", lead) or re.match(r"\s*received response", tail):
            answered = answered or v
        elif re.search(r"deni|re-?open|motion|court", lead):
            continue
        elif issued is None and answered is None:
            issued = v
    if issued and answered is None and re.search(r"respon\w*\s+(?:on\s+)?(?:the\s+)?same day", low):
        answered = issued
    if issued and answered and _before(answered, issued):
        answered = None
    return issued, answered


def approved_mark(text: str | None) -> bool:
    """The sheet's last column, which marks a person approved."""
    return _norm(text).lower() == "approved"


FORMS = ("I-130", "I-131", "I-140", "I-485", "I-765", "N-400")
# The petitions a person has one of: a second in one block is a second person.
PETITIONS = ("I-130", "I-140", "I-485")


def form_of(text: str | None) -> str | None:
    """The form's code alone: a name spilling in from the column beside it never stays, and a form that doesn't exist
    ("I-480") is none."""
    m = re.search(r"(?<![A-Za-z0-9])([IN])-(\d{3})(?![A-Za-z0-9])", _norm(text))
    code = f"{m.group(1)}-{m.group(2)}" if m else None
    return code if code in FORMS else None


# --- The case's basis --------------------------------------------------------------------------------------------

_EB1A = re.compile(r"\beb[- ]?1[- ]?a\b", re.I)
_NIW = re.compile(r"\beb[- ]?2[- ]?niw\b|\bniw\b", re.I)
_EB = re.compile(r"\beb[- ]?([123])\b", re.I)
_FAMILY = re.compile(r"marri|spouse|\bwife\b|husband|fianc|\bk-?1\b|citizen|\busc\b|green card holder|\bgc\b|\bf2a\b|"
                     r"\bir-?[15]\b|\bcr-?1\b|mother|father|parent|daughter|\bson\b|child", re.I)
_OTHER_BASIS = re.compile(r"cuban adjustment", re.I)


def basis_of(categories: list[str], forms: set[str]) -> tuple[str | None, str | None, str | None]:
    """(the category, "unclear" or None, why the case is left out or None) from a person's category cells and forms."""
    if not forms & set(PETITIONS) and "N-400" in forms:
        return None, None, "naturalization"
    text = " ".join(_norm(c) for c in categories)
    if _OTHER_BASIS.search(text):
        return None, None, "another basis"
    eb = set()
    for part in categories:
        part = _norm(part)
        if _EB1A.search(part):
            eb.add("EB-1A")
        elif _NIW.search(part):
            eb.add("EB-2 NIW")
        else:
            eb.update(f"EB-{m.group(1)}" for m in _EB.finditer(part))
    family = bool(_FAMILY.search(text)) or "I-130" in forms
    if len(eb) > 1 or (eb and family):
        return None, "unclear", None
    if eb:
        return eb.pop(), None, None
    if family:
        return "Family", None, None
    return None, "unclear", None


# --- People and their records ------------------------------------------------------------------------------------

def people(rows: list[dict]) -> list[list[dict]]:
    """The sheet's rows as people: a thick line closes one, and a block holding a second petition of one kind (two
    I-130s) is a second person. The table's end closes the last."""
    blocks: list[list[dict]] = []
    cur: list[dict] = []
    for r in rows:
        cur.append(r)
        if r.get("sep"):
            blocks.append(cur)
            cur = []
    if cur:
        blocks.append(cur)
    out: list[list[dict]] = []
    for block in blocks:
        person: list[dict] = []
        seen: set[str] = set()
        for r in block:
            form = form_of(r.get("form"))
            if form in PETITIONS and form in seen:
                out.append(person)
                person, seen = [], set()
            person.append(r)
            if form:
                seen.add(form)
        out.append(person)
    return out


# Something shaped like a date (a day, a year, the sheet's "Apr-25"), so a cell holding one that gave no date is
# counted as unread; a form's number ("I-765") isn't one.
_DATEISH = re.compile(rf"\d{{1,2}}/\d{{1,2}}|\b(?:19|20)\d{{2}}\b|{_MON_YY}", re.I)
# A work permit's own class when its row names one other than the I-485's (DACA's, OPT's): never the I-485's permit.
_OTHER_PERMIT = re.compile(r"^(daca|c ?\(?33\)?|c ?\(?3[abc]?\)?|c ?\(?8\)?|c ?\(?19\)?|a ?\(?12\)?|tps|(stem )?opt)$", re.I)
_FIELDS = ("filed", "biometrics", "rfe", "interview_notice", "interview", "approval", "card")


def form_dates(r: dict) -> tuple[dict, list[dict]]:
    """One row's form and its dates, and the cells that wrote a digit but gave no date (never guessed)."""
    form = form_of(r.get("form"))
    rfe_issued, rfe_answered = read_rfe(r.get("rfe"))
    decision, decided = read_approval(r.get("approval"))
    got = {"form": form, "filed": read_filed(r.get("filed")), "biometrics": read_biometrics(r.get("biometrics")),
           "rfe_issued": rfe_issued, "rfe_answered": rfe_answered,
           "interview_notice": read_first(r.get("interview_notice")), "interview": read_interview(r.get("interview")),
           "decision": decision, "decided": decided, "card": read_card(r.get("card"))}
    if form == "I-765" and _OTHER_PERMIT.match(_norm(r.get("category"))):
        got["other_permit"] = True
    read = {"filed": got["filed"], "biometrics": got["biometrics"], "rfe": rfe_issued or rfe_answered,
            "interview_notice": got["interview_notice"], "interview": got["interview"], "approval": decided,
            "card": got["card"]}
    unread = [{"form": form, "field": f} for f in _FIELDS
              if _DATEISH.search(r.get(f) or "") and not read[f] and not (f == "approval" and decision)]
    return {k: v for k, v in got.items() if v is not None}, unread


SELF_PETITIONS = ("EB-1A", "EB-2 NIW")
# Where each of a record's dates came from, to name what was left out.
_ORIGIN = {"priority_date": (None, "filed"), "i140_receipt": ("I-140", "filed"), "i140_decided": ("I-140", "decided"),
           "i485_receipt": ("I-485", "filed"), "biometrics": ("I-485", "biometrics"),
           "i485_rfe_issued": ("I-485", "rfe_issued"), "i485_rfe_answered": ("I-485", "rfe_answered"),
           "interview_scheduled": ("I-485", "interview_notice"),
           "interview": ("I-485", "interview"), "i485_decided": ("I-485", "decided"), "card": ("I-485", "card"),
           "ead": ("I-765", "decided"), "ap": ("I-131", "decided")}
# Each pair's first date comes no later than its second (biometrics come before the interview: one after it isn't the
# case's first). A pair that doesn't keeps the date another of the person's rows also gives, or loses both.
_ORDER = (("i140_receipt", "i140_decided"), ("i140_receipt", "i485_receipt"), ("i485_receipt", "biometrics"),
          ("i485_receipt", "i485_rfe_issued"), ("i485_receipt", "interview"), ("i485_receipt", "i485_decided"),
          ("i485_receipt", "interview_scheduled"), ("interview_scheduled", "interview"),
          ("biometrics", "interview"), ("interview", "i485_decided"), ("i485_decided", "card"))
_DECISION = {"i140_decided": "i140_decision", "i485_decided": "i485_decision"}
# The step a date is, so another row giving the same step can back it: a concurrent filing's forms share a filing day,
# and the I-130's row repeats the joint interview.
_STEP = {"priority_date": "filed", "i140_receipt": "filed", "i485_receipt": "filed", "biometrics": "biometrics",
         "interview_scheduled": "interview_notice", "interview": "interview"}


def _same(a: str, b: str) -> bool:
    """Two values of one step agree: days within a day, or the same month when either gives only a month."""
    import datetime as dt
    if len(a) == 10 and len(b) == 10:
        return abs((dt.date.fromisoformat(a) - dt.date.fromisoformat(b)).days) <= 1
    return a[:7] == b[:7]


def person_record(rows: list[dict], n: int, *, source: str, office: str, as_of: str) -> tuple[dict | None, dict]:
    """One person's merge record (or None, when the case is left out) and a report of its forms' dates, what was left
    out and why. Neither holds any of the sheet's words."""
    forms, unread = [], []
    for r in rows:
        got, missed = form_dates(r)
        forms.append(got)
        unread += missed
    marked = any(approved_mark(r.get("marker")) for r in rows)
    category, basis, left_out = basis_of([r.get("category") or "" for r in rows], {f["form"] for f in forms if f.get("form")})
    report = {"id": n, "forms": forms, "approved_mark": marked, "unread": unread, "dropped": [], "left_out": left_out}
    if category:
        report["category"] = category
    if basis:
        report["basis"] = basis
    if left_out:
        return None, report

    def first(code: str, permit: bool = False) -> dict:
        return next((f for f in forms if f.get("form") == code and not (permit and f.get("other_permit"))), {})

    i130, i140, i485, i765, i131 = first("I-130"), first("I-140"), first("I-485"), first("I-765", True), first("I-131")
    rec: dict = {"source": source, "key": str(n), "as_of": as_of, "office": office}
    if category:
        rec["category"] = category
    if category == "Family":
        rec["family_line"] = family_line_in_words(" ".join(r.get("category") or "" for r in rows))
    if basis:
        rec["basis"] = basis
    pd_from = None
    if i140:
        rec.update(i140_receipt=i140.get("filed"), i140_decided=i140.get("decided") if i140.get("decision") == "approved" else None)
        rec["i140_decision"] = "approved" if rec["i140_decided"] else None
        if category in SELF_PETITIONS:
            pd_from = i140
    if i130 and category == "Family":
        pd_from = i130
    if pd_from:
        rec["priority_date"] = pd_from.get("filed")
    if i485:
        rec.update(i485_receipt=i485.get("filed"), biometrics=i485.get("biometrics"),
                   i485_rfe_issued=i485.get("rfe_issued"), i485_rfe_answered=i485.get("rfe_answered"),
                   interview_scheduled=i485.get("interview_notice"), interview=i485.get("interview"), card=i485.get("card"))
        if i485.get("decision") == "approved" and i485.get("decided"):
            rec.update(i485_decided=i485["decided"], i485_decision="approved")
    for permit, field in ((i765, "ead"), (i131, "ap")):
        if permit.get("decision") == "approved" and permit.get("decided"):
            rec[field] = permit["decided"]
            filed = permit.get("filed")
            if (filed and _before(rec[field], filed)) or (rec.get("i485_receipt") and _before(rec[field], rec["i485_receipt"])):
                report["dropped"].append({"form": permit["form"], "field": "decided", "why": "before its filing"})
                del rec[field]
    rec = {k: v for k, v in rec.items() if v is not None}
    # The row each date came from, so only another row can back it.
    src = {"priority_date": pd_from, "i140_receipt": i140, "i485_receipt": i485, "biometrics": i485,
           "interview_scheduled": i485, "interview": i485}

    def drop(field: str, why: str) -> None:
        if field not in rec:
            return
        form, what = _ORIGIN[field]
        report["dropped"].append({"form": form or (pd_from or {}).get("form"), "field": what, "why": why})
        del rec[field]
        if field in _DECISION:
            rec.pop(_DECISION[field], None)

    def backed(field: str) -> bool:
        step = _STEP.get(field)
        return bool(step) and any(f is not src.get(field) and f.get(step) and _same(f[step], rec[field]) for f in forms)

    for field in [f for f in _ORIGIN if f in rec and rec[f] > as_of]:
        drop(field, "after the sheet's day")
    pairs = list(_ORDER) + ([("priority_date", "i485_receipt")] if category == "Family" else [])
    clash: set[str] = set()
    for a, b in pairs:
        if a in rec and b in rec and _before(rec[b], rec[a]):
            keep_a, keep_b = backed(a), backed(b)
            clash.update([b] if keep_a and not keep_b else [a] if keep_b and not keep_a else [a, b])
    for field in sorted(clash, key=list(_ORIGIN).index):
        drop(field, "out of order")
    # The sheet's own mark says the person was approved, when the I-485's approval cell gave no day and wasn't pending.
    if marked and i485 and "i485_decision" not in rec and i485.get("decision") != "pending":
        rec["i485_decision"] = "approved"
    return rec, report


# --- The PDF's grid ----------------------------------------------------------------------------------------------

THICK = 0.6     # a line this wide or wider closes a person (the sheet's cell borders are about 0.3)
NEAR = 1.5      # two edges this close are one


def row_edges(header_bottom: float, tops: list[float], bottom: float) -> list[float]:
    """The rows' edges from the header's bottom to the table's: every cell border between, near ones as one."""
    out = [header_bottom]
    for t in sorted(tops):
        if header_bottom + NEAR < t < bottom - NEAR and t - out[-1] > NEAR:
            out.append(t)
    return out + [bottom]


# Each header as the letters and digits it holds, and the field its column fills; None is a column never kept.
_COLUMNS = {"name": None, "formtype": "form", "category": "category", "prioritydate": "filed", "biometrics": "biometrics",
            "rfe": "rfe", "interviewnotice": "interview_notice", "interview": "interview", "interviewer": None,
            "apiinfo": None, "approval": "approval", "militaryyn": None, "": "marker"}
_COLUMN_PREFIXES = {"informationgivenat": None, "cardproduced": "card", "countrypartof": None}


def column_fields(headers: list[str]) -> list[str | None]:
    """Each column's field by its header. A header it doesn't know refuses the sheet: its columns changed."""
    out: list[str | None] = []
    for h in headers:
        k = re.sub(r"[^a-z0-9]", "", (h or "").lower())
        if k in _COLUMNS:
            out.append(_COLUMNS[k])
            continue
        hit = [f for p, f in _COLUMN_PREFIXES.items() if k.startswith(p)]
        if not hit:
            raise ValueError(f"the sheet's columns changed: no column is called {_norm(h)!r}")
        out.append(hit[0])
    kept = [f for f in out if f]
    if len(kept) != len(set(kept)) or not {"form", "filed", "approval"} <= set(kept):
        raise ValueError(f"the sheet's columns changed: {[_norm(h) for h in headers]}")
    return out


def read_pdf(path: str) -> tuple[list[dict], dict]:
    """The table's rows, each {field: the cell's text, "sep": a thick line under it, "page"}, and what was read. The
    name column and the columns never kept don't reach a row. A page with no column rules (a disclaimer, a list of
    interview questions) isn't the table."""
    import pdfplumber

    rows: list[dict] = []
    counts = {"pages": 0, "table_pages": 0, "rows": 0, "empty_rows": 0}
    fields_seen: list[str | None] | None = None
    with pdfplumber.open(path) as pdf:
        for n, page in enumerate(pdf.pages, 1):
            counts["pages"] += 1
            rules = [ln for ln in page.lines if abs(ln["x0"] - ln["x1"]) < 0.5]
            xs = sorted({round(ln["x0"], 1) for ln in rules})
            if len(xs) < 4:
                continue
            counts["table_pages"] += 1
            flat = [ln for ln in page.lines if abs(ln["top"] - ln["bottom"]) < 0.5]
            thick = sorted(ln["top"] for ln in flat if (ln.get("linewidth") or 0) >= THICK)
            top = thick[0]
            header_bottom = next(y for y in thick if y > top + 5)
            bottom = max(ln["bottom"] for ln in rules)
            # The last column (the sheet's approved mark) has no rule on its right: its edge is the filled band's.
            right = max([r["x1"] for r in page.rects] + [xs[-1] + (xs[-1] - xs[-2])])
            xs = xs + [round(right, 1)]
            head = page.filter(lambda o: o.get("object_type") != "char" or o["top"] < header_bottom)
            headers = [head.crop((x0, top - 1, x1, header_bottom + 8)).extract_text() or ""
                       for x0, x1 in zip(xs, xs[1:])]
            fields = column_fields(headers)
            if fields_seen is not None and fields != fields_seen:
                raise ValueError(f"page {n}: the columns differ from the first page's")
            fields_seen = fields
            borders = [c["top"] for c in page.curves if c["bottom"] - c["top"] < 1 and c["x1"] - c["x0"] > 20]
            edges = row_edges(header_bottom, borders + [ln["top"] for ln in flat], bottom)
            body = page.filter(lambda o: o.get("object_type") != "char" or o["top"] >= header_bottom - 0.2)
            table = body.extract_table({"vertical_strategy": "explicit", "horizontal_strategy": "explicit",
                                        "explicit_vertical_lines": xs, "explicit_horizontal_lines": edges})
            for (_y0, y1), cells in zip(zip(edges, edges[1:]), table or []):
                sep = any(abs(y - y1) < NEAR for y in thick)
                r = {f: _norm(c) for f, c in zip(fields, cells) if f}
                if not any(r.values()):
                    counts["empty_rows"] += 1
                    if sep and rows:
                        rows[-1]["sep"] = True
                    continue
                rows.append({**r, "sep": sep, "page": n})
    counts["rows"] = len(rows)
    # The sheet's shape, its columns' fields in order: what tells one sheet from another when it's shared untitled.
    counts["columns"] = [f or "" for f in fields_seen or []]
    return rows, counts


def read_sheet(path: str, *, source: str, office: str, as_of: str) -> tuple[list[dict], list[dict], dict]:
    """The sheet's records, one per person whose case is kept, each person's report, and the counts."""
    rows, counts = read_pdf(path)
    records, reports = [], []
    for n, person in enumerate(people(rows), 1):
        rec, rep = person_record(person, n, source=source, office=office, as_of=as_of)
        reports.append(rep)
        if rec:
            records.append(rec)
    counts.update(people=len(reports), records=len(records))
    return records, reports, counts

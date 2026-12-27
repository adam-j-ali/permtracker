"""What people's posts say of their own asylum cases, for the asylum totals alone (lib_reported_summary.asylum_view).

The Privacy Policy's "Posts people share about their own cases" says what is kept: the I-589's days, the asylum office, and
whether the office granted the case, sent it to an immigration judge or denied it. Nothing else of a post leaves `records`,
no page, search, download or API lists one, and nothing joins the green card cases of the same person: a poster's code here
is made apart from the one on their other posts.

`records` runs where the posts are read, `scripts/ingest_community_posts.py load-asylum` stores what it gives, and
scripts/build_reported_cases.py hands `joined` to the totals. OPEN stays off until the live /privacy carries the sentence:
while it's off nothing is stored and nothing stored counts.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import re
from collections.abc import Iterable
from pathlib import Path

import lib_post_dates as post_dates
import lib_reported_summary as summary

OPEN = False

TABLE = "community_asylum_posts"
DAYS = ("filed", "fingerprints", "interview", "decided")
FACTS = (*DAYS, "outcome", "office")
COLUMNS = ("source", "key", *FACTS)
# How many of its days make two tellings one case whatever else they say.
SAME_DAYS = 2
# Each of the totals' waits, by the two days it runs between.
WAITS = {"filedToFingerprints": ("filed", "fingerprints"), "filedToInterview": ("filed", "interview"),
         "interviewToDecision": ("interview", "decided"), "filedToDecision": ("filed", "decided")}

# An asylum case takes the steps an I-485 does, so its post is read by the I-485's rules with the form's name put in.
STEPS = {"filed": "i485_receipt", "fingerprints": "biometrics", "interview": "interview", "decided": "i485_decided"}
OUTCOMES = {"approved": "granted", "denied": "denied"}
REFERRED = re.compile(r"\b(?:referred|referral)\b(?:\s+(?:to|before)\s+(?:an?\s+|the\s+)?(?:immigration\s+)?(?:judge|court|ij|eoir)\b)?", re.I)
IN_ITS_WORDS = (
    (re.compile(r"\b(?:affirmative[ \t]+)?asylum\b(?:[ \t]+(?:application|case|claim|petition)\b)?(?:[ \t]*\(?(?:form[ \t]+)?i?[- ]?589\)?)?"
                r"|\b(?:form[ \t]+)?i?[- ]?589\b", re.I), "I-485"),
    (re.compile(r"\b(?:filed|submitted|applied(?:[ \t]+for)?)[ \t]+(?:my[ \t]+|the[ \t]+|an?[ \t]+)?I-485\b", re.I), "I-485 filed"),
    (re.compile(r"\bfinger\s?print\w*", re.I), "biometrics"),
    (re.compile(r"\b(?:work\s+(?:permit|authorization)|employment\s+authorization|i?[- ]?765)\b", re.I), "EAD"),
    (REFERRED, "I-485 denied"),
    (re.compile(r"\bgranted\b", re.I), "approved"),
)
# A clause that gives no day of the case's own: an approval only recommended, a denial only intended, an interview not held,
# fingerprints taken for the work permit.
_PERMIT, _PRINTS = r"\b(?:ead|work\s+permit|i?[- ]?765)\b", r"\b(?:bio|finger)"
NOT_A_STEP = re.compile(r"\brecommend\w*|\bintent\s+to\s+deny\b|\bnoid\b|\bcancel\w*|\breschedul\w*|\bpostpone\w*|\bno[- ]show\b"
                        rf"|{_PERMIT}.*{_PRINTS}|{_PRINTS}.*{_PERMIT}", re.I)
# Another process, or somebody else's case: such a post says nothing sure of an asylum office's work.
ANOTHER_PROCESS = re.compile(r"\bcredible\s+fear\b|\bcfi\b|\btps\b|\bi?[- ]?821\b|\bi?[- ]?730\b|\bclients?\b", re.I)
IN_COURT = re.compile(r"\b(?:judges?|courts?|ij|eoir|bia|hearing|defensive\w*|removal|deport\w*|nta|notice\s+to\s+appear|appeal\w*)\b", re.I)

OFFICES_FILE = Path(__file__).resolve().parent.parent / "src" / "lib" / "asylumOffices.ts"
OFFICE_LINE = re.compile(r'\{ id: "([a-z-]+)", name: "([^"]+)", place: "([^",]+), [A-Z]{2}" \}')


def _office_words() -> dict[str, str]:
    """What people call each asylum office, by the office it means: its name, or the city it sits in. A word two offices
    answer to ("New York") means neither."""
    found = OFFICE_LINE.findall(OFFICES_FILE.read_text(encoding="utf-8"))
    if not found:
        raise ValueError(f"no asylum office was read from {OFFICES_FILE.name}")
    means: dict[str, set[str]] = {}
    for office, name, city in found:
        for word in (name.split(", ")[-1].removesuffix(" Branch"), city):
            means.setdefault(word.lower(), set()).add(office)
    return {word: ids.pop() for word, ids in means.items() if len(ids) == 1}


OFFICE_WORDS = _office_words()
OFFICE_IDS = frozenset(OFFICE_WORDS.values())
_NAMED = "|".join(map(re.escape, OFFICE_WORDS))
OFFICE_SAID = re.compile(rf"\b({_NAMED})\s+(?:asylum\s+)?office\b|\boffice\s*(?::|is|in|at)\s*({_NAMED})\b"
                         rf"|\binterview\w*\b[^.\n]{{0,30}}?\b(?:at|in)\s+(?:the\s+)?({_NAMED})\b", re.I)


def office_said(text: str) -> str | None:
    """The one asylum office a post names as the case's, or None."""
    said = {OFFICE_WORDS[word.lower()] for m in OFFICE_SAID.finditer(text) for word in m.groups() if word}
    return said.pop() if len(said) == 1 else None


def read(text: str, posted: dt.date, order: str) -> dict[str, str]:
    """The FACTS one person's post gives of their own asylum case at an asylum office, each day whole and no later than the
    post; empty when it's about anything else, or can't be told. `order` is how the chat writes days."""
    referred = bool(REFERRED.search(text))
    if not post_dates.about_asylum(text) or ANOTHER_PROCESS.search(text) or (IN_COURT.search(text) and not referred):
        return {}
    said = post_dates.CLAUSE.sub(lambda m: " " if NOT_A_STEP.search(m.group(0)) else m.group(0), text)
    for theirs, ours in IN_ITS_WORDS:
        said = theirs.sub(ours, said)
    got = post_dates.read_post(said, posted, "i485", order) or {}
    out = {day: v for day, step in STEPS.items() if len(v := got.get(step, "")) == 10 and v <= posted.isoformat()}
    outcome = OUTCOMES.get(got.get("i485_decision", ""))
    if referred:
        # "Denied and referred" doesn't say which one the office's letter said.
        outcome = "referred" if outcome == "denied" and not re.search(r"\bdenied\b", text, re.I) else None
    if outcome and "decided" in out:
        out["outcome"] = outcome
    else:
        out.pop("decided", None)
    office = office_said(text) if out else None
    return {**out, "office": office} if office else out


def _settled(readings: list[dict[str, str]]) -> dict[str, str] | None:
    """One person's case from all their posts, or None when they don't tell one: it needs the filing day and a later one,
    in order. Two filing days are two cases, and a fact given two ways is left out."""
    said = {f: {r[f] for r in readings if f in r} for f in FACTS}
    if len(said["filed"]) != 1:
        return None
    if len(said["decided"]) > 1 or len(said["outcome"]) > 1:
        said["decided"], said["outcome"] = set(), set()
    case = {f: v.pop() for f, v in said.items() if len(v) == 1}
    later = [case[d] for d in DAYS[1:] if d in case]
    in_order = all(case["filed"] <= d <= case.get("decided", d) for d in later)
    return case if later and in_order else None


def _code(*parts: str) -> str:
    return hashlib.sha256(":".join(parts).encode()).hexdigest()[:16]


def records(posts: Iterable[dict], salt: str) -> list[dict[str, str]]:
    """What `load-asylum` stores: one record for each person who told their case, from every post they wrote about it. A post
    is {"source", "sender", "posted" (a date), "order", "text"}; one with no sender can't be told from another person's."""
    if not salt:
        raise ValueError("no salt to make a poster's code with")
    by: dict[tuple[str, str], list[dict[str, str]]] = {}
    for p in posts:
        if p["sender"] and (got := read(p["text"], p["posted"], p["order"])):
            by.setdefault((p["source"], str(p["sender"])), []).append(got)
    return [{"source": source, "key": _code(salt, "asylum", source, sender), **case}
            for (source, sender), readings in sorted(by.items()) if (case := _settled(readings))]


def check(record: dict) -> None:
    """Refuse a record that holds anything but the facts the policy names. The message never repeats a value."""
    if extra := set(record) - set(COLUMNS):
        raise ValueError(f"an asylum record holds fields it may not: {sorted(extra)}")
    if not all(isinstance(record.get(f), str) and record[f] for f in ("source", "key", "filed")):
        raise ValueError("an asylum record needs its source, its key and the day its I-589 was filed")
    for day in DAYS:
        if day in record and dt.date.fromisoformat(record[day]).isoformat() != record[day]:
            raise ValueError(f"an asylum record's {day} isn't a day")
    if record.get("outcome", "granted") not in summary.ASYLUM_OUTCOMES or record.get("office", "newark") not in OFFICE_IDS:
        raise ValueError("an asylum record names an outcome or an office the site doesn't list")


def _same_case(a: dict, b: dict) -> bool:
    """Whether two posters tell one case, by the site's own rule (sameAsylumCase in convex/lib/asylumTimeline.ts): two of its
    days the same, or one the same and nothing they both hold that differs. It says only who a post is about."""
    days = sum(1 for d in DAYS if a.get(d) and a.get(d) == b.get(d))
    return days >= SAME_DAYS or (days == 1 and all(not a.get(f) or not b.get(f) or a[f] == b[f] for f in FACTS))


def _told_already(post: dict, row: dict) -> bool:
    """Whether a case shared or saved on the site is this one. The site sends how many days each step took and no day, so
    they're one case when two waits from the filing are the same, which is two later days, and nothing else differs."""
    same = sum(1 for w in WAITS if w.startswith("filed") and w in post and post[w] == row.get(w))
    return same >= SAME_DAYS and not any(f in post and f in row and post[f] != row[f] for f in (*WAITS, "outcome", "office"))


def _totals_row(record: dict) -> dict:
    """A stored record as the totals read one: day counts, the outcome, the office and each fact's mark. `from` is where it
    was posted."""
    who = _code("asylum-post", record["source"], record["key"])
    day = {d: dt.date.fromisoformat(record[d]) for d in DAYS if record.get(d)}
    took = {w: (day[b] - day[a]).days for w, (a, b) in WAITS.items() if a in day and b in day}
    given = {f: record[f] for f in ("outcome", "office") if record.get(f)}
    used = {**{w: WAITS[w] for w in took}, **{f: (f,) for f in given}}
    marks = {i: [_code(who, fact, record[fact]) for fact in facts] for i, facts in used.items()}
    return {"person": who, "from": record["source"], "factMarks": marks, **took, **given}


def joined(shared: list[dict], stored: list[dict]) -> list[dict]:
    """The cases shared or saved on the site with the posted ones beside them, each person once. A posted case already told
    is counted as that person's and keeps its own facts and marks, as a shared timeline does (asylumCasesOnce in
    convex/lib/asylumTimeline.ts)."""
    out = [dict(r) for r in shared]
    kept: list[tuple[dict, dict]] = []
    fullest = lambda r: (-sum(1 for f in FACTS if r.get(f)), r["source"], r["key"])  # noqa: E731
    for record in sorted(stored, key=fullest):
        post = _totals_row(record)
        same = next((row for r, row in kept if _same_case(record, r)), None) or next((row for row in out[:len(shared)] if _told_already(post, row)), None)
        if same:
            post.update({k: same[k] for k in ("person", "heldBy") if k in same})
        else:
            kept.append((record, post))
        out.append(post)
    return out

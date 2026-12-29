"""What people's posts say of their own TPS or DACA case (Form I-821 or I-821D), for totals alone.

The Privacy Policy's "Posts people share about their own cases" says what is kept: the program, the day the form was filed,
the day it was approved or denied, and which. Nothing else of a post leaves `records` (no office, no country, no first or
renewal), no page, search, download or API lists one, and nothing joins it to the same person's other posts: a poster's code
here is made apart from theirs elsewhere.

`records` runs where the posts are read and `scripts/ingest_community_posts.py load-protection` stores what it gives. OPEN is
the switch the policy's sentence stands behind: with it off nothing is stored.
"""
from __future__ import annotations

import datetime as dt
import re
from collections.abc import Iterable

import lib_asylum_posts as asylum
import lib_post_dates as post_dates

OPEN = True

TABLE = "community_protection_posts"
DAYS = ("filed", "decided")
FACTS = (*DAYS, "outcome")
COLUMNS = ("source", "key", "program", *FACTS)
PROGRAMS = {"tps": re.compile(r"\btps\b|\btemporary\s+protected\s+status\b|\bi[- ]?821\b(?![- ]?d\b)", re.I),
            "daca": re.compile(r"\bdaca\b|\bi[- ]?821[- ]?d\b|\bdeferred\s+action\s+for\s+childhood\b", re.I)}
# Another process, somebody else's case, or a post about the card rather than the status: nothing sure of an I-821.
ANOTHER_PROCESS = re.compile(r"\basylum\b|\bi?\W{0,2}(?:589|130|140|485|131|129f?)\b|\baos\b|\badjust\w*\s+of\s+status\b|"
                             r"\bgreen\s*card\b|\bperm\b|\beb\W?[1-5]\b|\bh\W?1b?\b|\bn\W?400\b|\bclients?\b|\bcourt\b|\bjudge\b", re.I)
# A clause about the work permit or the fingerprint appointment gives no day of the status.
NOT_THE_STATUS = re.compile(r"\b(?:ead|work\s+permit|i[- ]?765|765|card|bio\w*|finger\w*|advance\s+parole|i[- ]?131)\b|"
                            r"\bcancel\w*|\breschedul\w*", re.I)
OUTCOMES = ("approved", "denied")
# A first filing or a renewal isn't kept, so the word goes before the post is read; "filed my I-485" is read as its filing.
_KIND_OF_FILING = re.compile(r"\s*\b(?:initial|renewal|re-?registration|application)\b", re.I)
FILED_THE_FORM = asylum.IN_ITS_WORDS[1][0]


def about(text: str) -> str | None:
    """The one program a post names, or None."""
    named = [program for program, words in PROGRAMS.items() if words.search(text)]
    return named[0] if len(named) == 1 else None


def read(text: str, posted: dt.date, order: str) -> dict[str, str]:
    """The program and FACTS one person's post gives of their own I-821 or I-821D, each day whole and no later than the post;
    empty when it's about anything else, or can't be told."""
    program = about(text)
    if not program or ANOTHER_PROCESS.search(text):
        return {}
    said = post_dates.CLAUSE.sub(lambda m: " " if NOT_THE_STATUS.search(m.group(0)) else m.group(0), text)
    said = _KIND_OF_FILING.sub("", PROGRAMS[program].sub("I-485", said))
    said = FILED_THE_FORM.sub("I-485 filed", said)
    got = post_dates.read_post(said, posted, "i485", order, partial=True) or {}
    out = {day: v for day, step in (("filed", "i485_receipt"), ("decided", "i485_decided"))
           if len(v := got.get(step, "")) == 10 and v <= posted.isoformat()}
    outcome = got.get("i485_decision")
    if outcome in OUTCOMES and "decided" in out:
        out["outcome"] = outcome
    else:
        out.pop("decided", None)
    if out.get("decided", "9999") < out.get("filed", ""):
        return {}
    return {"program": program, **out} if out else {}


def records(posts: Iterable[dict], salt: str) -> list[dict[str, str]]:
    """What `load-protection` stores: one record for each person and program, from every post they wrote about it; a fact
    given two ways is left out. Posts are shaped as lib_asylum_posts.records takes them."""
    if not salt:
        raise ValueError("no salt to make a poster's code with")
    by: dict[tuple[str, str, str], list[dict[str, str]]] = {}
    for p in posts:
        if p["sender"] and (got := read(p["text"], p["posted"], p["order"])):
            by.setdefault((p["source"], str(p["sender"]), got["program"]), []).append(got)
    out = []
    for (source, sender, program), readings in sorted(by.items()):
        said = {f: {r[f] for r in readings if f in r} for f in FACTS}
        if len(said["decided"]) > 1 or len(said["outcome"]) > 1:
            said["decided"], said["outcome"] = set(), set()
        case = {f: v.pop() for f, v in said.items() if len(v) == 1}
        if case:
            out.append({"source": source, "key": asylum._code(salt, "protection", program, source, sender),
                        "program": program, **case})
    return out


def check(record: dict) -> None:
    """Refuse a record that holds anything but the facts the policy names. The message never repeats a value."""
    if extra := set(record) - set(COLUMNS):
        raise ValueError(f"a TPS or DACA record holds fields it may not: {sorted(extra)}")
    if not all(isinstance(record.get(f), str) and record[f] for f in ("source", "key", "program")) \
            or record["program"] not in PROGRAMS or not any(record.get(f) for f in DAYS):
        raise ValueError("a TPS or DACA record needs its source, its key, its program and a day")
    for day in DAYS:
        if day in record and dt.date.fromisoformat(record[day]).isoformat() != record[day]:
            raise ValueError(f"a TPS or DACA record's {day} isn't a day")
    if record.get("outcome", "approved") not in OUTCOMES:
        raise ValueError("a TPS or DACA record's outcome is approved or denied")

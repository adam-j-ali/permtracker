"""Who was sponsored: the floor, the ranking and the names both builders use.

ingest_perm_history.py counts FY2016 to FY2023 into perm_history_facets and build_entity_detail.py counts the
published files since into perm_entity_facets and perm_docs, by one rule.
"""
from __future__ import annotations

import json
import pathlib
import re

WORKER_FLOOR = 10  # cases an entity needs before its breakdowns are written
WORKER_TOP = 6
WORKER_FIELDS = ("citizenship", "visa_class")  # the two DOL's newer form still publishes
H1B = "H-1B"
NOT_STATED = "Not stated"
#: DOL's codes for a worker's status that aren't a visa's own name, in words.
_STATUSES = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "worker_statuses.json").read_text())
STATUS_WORDS = _STATUSES["words"]
_COUNTRIES = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "dol_countries.json").read_text())
#: The worker fields a filer typed, which DOL's older files print in capitals.
TYPED_FIELDS = ("institution", "major")
#: What a filer writes in a typed field to say it has no answer: never counted as a school or a field of study.
NO_ANSWER = frozenset({"N/A", "NA", "N.A.", "NONE", "NOT APPLICABLE"})
_SMALL = frozenset("a an and as at by da de del des di do du e el en et for in la of on or the to with y".split())
_CAPS = frozenset("A&M BS CIS CUNY IIT II III IT IV JNTU MBA MIS MIT MS NIT NTR PG SUNY UCLA UK US USA".split())
_INITIALS = re.compile(r"(?:[A-Z]\.)+[A-Z]?")


def in_title_case(value: str) -> str:
    """UNIVERSITY OF TEXAS AT DALLAS as University of Texas at Dallas; what a filer typed in mixed case is left as typed."""
    if value != value.upper():
        return value

    def word(m: re.Match) -> str:
        w = m.group()
        if w in _CAPS or _INITIALS.fullmatch(w):
            return w
        return w.lower() if w.lower() in _SMALL and m.start() > 0 and value[m.start() - 1] == " " else w[0] + w[1:].lower()

    return re.sub(r"\bMc([a-z])", lambda m: "Mc" + m[1].upper(), re.sub(r"[^\W\d_][^\W_]*(?:[&'.][^\W_]+)*", word, value))


def one_country(name: str) -> str:
    """The one spelling our records hold for a country DOL's files print two ways."""
    return _COUNTRIES["same"].get(name, name)


def one_visa(visa: str | None) -> str | None:
    """The one spelling the case search holds for a visa DOL's forms name two ways."""
    return _STATUSES["same"].get(visa, visa) if visa else visa


def one_spelling(counts: dict[str, int]) -> dict[str, int]:
    """A typed field's counts, one entry for each name whatever its capitals and spacing, under its commonest spelling."""
    held: dict[str, list[tuple[int, str]]] = {}
    for value, n in counts.items():
        held.setdefault(" ".join(value.casefold().split()), []).append((n, value))
    return {max(spellings)[1]: sum(n for n, _ in spellings) for spellings in held.values()}


def country_label(name: str) -> str:
    """A country in DOL's capitals as a page reads it: TRINIDAD AND TOBAGO is Trinidad and Tobago."""
    return _COUNTRIES["labels"].get(name) or in_title_case(name)


def display(facet: str, value: str) -> str:
    """The value as a page reads it. DOL's file prints countries in upper case and a status as a code; a blank is
    said, never dropped, so a share over every case stays true."""
    if not value:
        return NOT_STATED
    if facet == "citizenship":
        return country_label(value)
    if facet == "visa_class":
        return STATUS_WORDS.get(value, value)
    if facet in TYPED_FIELDS:
        return in_title_case(value)
    return value

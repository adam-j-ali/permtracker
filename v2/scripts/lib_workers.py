"""Who was sponsored: the floor, the ranking and the names both builders use.

ingest_perm_history.py counts FY2016 to FY2023 into perm_history_facets and build_entity_detail.py counts the
published files since into perm_entity_facets and perm_docs, by one rule.
"""
from __future__ import annotations

import re

WORKER_FLOOR = 10  # cases an entity needs before its breakdowns are written
WORKER_TOP = 6
WORKER_FIELDS = ("citizenship", "visa_class")  # the two DOL's newer form still publishes
H1B = "H-1B"
NOT_STATED = "Not stated"
#: DOL's codes for a worker's status that aren't a visa's own name.
STATUS_WORDS = {
    "NOT IN USA": "Living abroad", "PAROLEE": "Paroled into the U.S.", "EWI": "Entered without inspection",
    "VWT": "Visa waiver, visitor", "VWB": "Visa waiver, business", "I": "I (press)", "A1/A2": "A-1 or A-2",
}
#: The worker fields a filer typed, which DOL's older files print in capitals.
TYPED_FIELDS = ("institution", "major")
#: What a filer writes in a typed field to say it has no answer: never counted as a school or a field of study.
NO_ANSWER = frozenset({"N/A", "NA", "N.A.", "NONE", "NOT APPLICABLE"})
_SMALL = frozenset("a an and as at by da de del des di do du e el en et for in la of on or the to with y".split())
_CAPS = frozenset("A&M BS CIS CUNY IIT II III IT IV JNTU MBA MIS MIT MS NIT NTR PG SUNY UCLA UK US USA".split())
_INITIALS = re.compile(r"(?:[A-Z]\.)+[A-Z]?")


def _in_title_case(value: str) -> str:
    """UNIVERSITY OF TEXAS AT DALLAS as University of Texas at Dallas; what a filer typed in mixed case is left as typed."""
    if value != value.upper():
        return value

    def word(m: re.Match) -> str:
        w = m.group()
        if w in _CAPS or _INITIALS.fullmatch(w):
            return w
        return w.lower() if w.lower() in _SMALL and m.start() > 0 and value[m.start() - 1] == " " else w[0] + w[1:].lower()

    return re.sub(r"[^\W\d_][^\W_]*(?:[&'.][^\W_]+)*", word, value)


def display(facet: str, value: str) -> str:
    """The value as a page reads it. DOL's file prints countries in upper case and a status as a code; a blank is
    said, never dropped, so a share over every case stays true."""
    if not value:
        return NOT_STATED
    if facet == "citizenship":
        return " ".join(w.capitalize() if w.isalpha() else w for w in value.lower().split())
    if facet == "visa_class":
        return STATUS_WORDS.get(value, value)
    if facet in TYPED_FIELDS:
        return _in_title_case(value)
    return value

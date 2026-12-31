"""Who was sponsored: the floor, the ranking and the names both builders use.

ingest_perm_history.py counts FY2016 to FY2023 into perm_history_facets and build_entity_detail.py counts the
published files since into perm_entity_facets and perm_docs, by one rule.
"""
from __future__ import annotations

WORKER_FLOOR = 10  # cases an entity needs before its breakdowns are written
WORKER_TOP = 6
WORKER_FIELDS = ("citizenship", "visa_class")  # the two DOL's newer form still publishes
H1B = "H-1B"
NOT_STATED = "Not stated"


def display(facet: str, value: str) -> str:
    """The value as a page reads it. DOL's file prints countries in upper case, and a worker with no visa as
    NOT IN USA; a blank is said, never dropped, so a share over every case stays true."""
    if not value:
        return NOT_STATED
    if facet == "citizenship":
        return " ".join(w.capitalize() if w.isalpha() else w for w in value.lower().split())
    if facet == "visa_class" and value == "NOT IN USA":
        return "Living abroad"
    return value

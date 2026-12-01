"""The case index's status groups, read from the one rule the site keeps.

Owns: applying scripts/data/status_groups.json, which src/lib/caseIndex/statusGroupsDocument.ts writes from the
TypeScript that decides a status's group (caseStatusTint's ordered rules in src/lib/statusTone.ts, USCIS's groups in
src/lib/uscis/statusGroups.ts). Nothing here decides a word itself: a DOL word is tried against the file's rules in
order, a USCIS title is looked up by name. scripts/test_status_groups.py holds every word the file lists to the group
the file gives it, so this reader and the TypeScript can't drift.
"""
from __future__ import annotations

import json
import pathlib
import re

_DOC = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "status_groups.json").read_text())

GROUPS: tuple[str, ...] = tuple(_DOC["groups"])
FINAL_GROUPS: frozenset[str] = frozenset(_DOC["final_groups"])
_RULES: list[tuple[re.Pattern[str], str]] = [(re.compile(r["pattern"]), r["tint"]) for r in _DOC["dol"]["rules"]]
_FALLBACK: str = _DOC["dol"]["fallback_tint"]
_EMPTY: str = _DOC["dol"]["empty_group"]
_TINT_GROUP: dict[str, str] = _DOC["dol"]["tint_group"]
DOL_WORDS: dict[str, dict[str, dict]] = _DOC["dol"]["words"]
USCIS_KEY_GROUP: dict[str, dict] = _DOC["uscis"]["key_group"]
_USCIS_ALIAS: dict[str, str] = _DOC["uscis"]["sample_alias"]
USCIS_TITLES: dict[str, str] = _DOC["uscis"]["titles"]
_TITLE_KEY: dict[str, str] = {t.lower(): k for t, k in USCIS_TITLES.items()}

# The status table each index program's words belong to: H-2A, H-2B and CW-1 share the seasonal sweep's.
WORDS_PROGRAM = {"perm": "perm", "pwd": "pwd", "lca": "lca", "h2a": "seasonal", "h2b": "seasonal", "cw1": "seasonal"}


def canonical_status(status: str | None) -> str:
    """A DOL status as every table stores it: upper case, spaces collapsed (canonicalStatus in caseStatusVocabulary.ts)."""
    return " ".join((status or "").upper().split())


def dol_tint(status: str | None) -> str:
    """caseStatusTint, from the shared rules: the first rule matching the upper-cased word, else the fallback."""
    u = canonical_status(status)
    if not u:
        return "flat"
    return next((tint for rx, tint in _RULES if rx.search(u)), _FALLBACK)


def dol_group(status: str | None) -> str:
    """The group a DOL word is in, any program, any casing; an empty word is "other"."""
    u = canonical_status(status)
    return _TINT_GROUP[dol_tint(u)] if u else _EMPTY


def dol_final(program: str, status: str | None) -> bool:
    """Whether a DOL word is final: the sweep's own set for a word the site lists, else whether its group is decided."""
    u = canonical_status(status)
    known = DOL_WORDS.get(WORDS_PROGRAM.get(program, program), {}).get(u)
    if known is not None:
        return bool(known["final"])
    return dol_group(u) in FINAL_GROUPS


def is_known_dol_word(program: str, status: str | None) -> bool:
    """Whether the site's vocabulary lists this word for the program (a builder names the ones it doesn't)."""
    return canonical_status(status) in DOL_WORDS.get(WORDS_PROGRAM.get(program, program), {})


def uscis_group(title: str | None, sample_group: str | None = None) -> tuple[str, bool]:
    """(group, final) for a USCIS title: the title's own group when the site lists it, else the sample's, else other."""
    key = _TITLE_KEY.get((title or "").strip().lower())
    if key is None:
        g = sample_group or ""
        key = _USCIS_ALIAS.get(g, g)
    got = USCIS_KEY_GROUP.get(key)
    return (got["group"], bool(got["final"])) if got else ("other", False)

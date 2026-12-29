"""How long each step took for people like one case: the groups a person's own step is set beside.

A signed-in page says how long a step took, or has run, beside people in that same step. The closer the group, the more
the comparison means, so each step's finished cases are counted here in every group a case can be matched to: by field
office or consulate, by green card category, by a country with its own line in the visa bulletin, and by when the step
finished. The page picks the closest group that has enough people (src/lib/stepPeers.ts) and says which it was.

Counted from the publicly listed timelines alone, each once, as a reader's own time frame is (lib_reported_summary.
step_days): nobody who shared a timeline here, or lets a saved case count, is in a group this fine. No group under
PEER_FLOOR people is stored, and no case's own days are.
"""
from __future__ import annotations

import collections
import datetime as dt
from typing import Iterable

import lib_reported_summary as rs

#: The fewest people a comparison is made with (REPORTED_MIN_PEOPLE in src/lib/caseStepEstimates.ts).
PEER_FLOOR = 20
#: The days this share of the people took or fewer, in hundredths: tenths and quarters. src/lib/stepPeers.ts MARKS.
MARKS = (10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90)
#: How far back a step's finishing quarter and year are kept.
YEARS_BACK = 4
#: What "right now" covers: the last 6 months, else the last 24.
RECENT = (("r6", rs.RECENT_DAYS), ("r24", rs.WIDE_DAYS))

#: The green card category a case is matched on, by the case's own words: EB-1's kinds and an unnamed one together.
CATEGORY_KEYS = {**{k: "eb1" for k in ("EB-1", *rs.EB1_KINDS)}, "EB-2": "eb2", "EB-2 NIW": "niw", "EB-3": "eb3", "EB-3 EW": "ew"}
#: A country with its own line in the visa bulletin. Everyone else is one line, so it's no closer a match.
COUNTRY_KEYS = {"India": "india", "China (mainland born)": "china", "Mexico": "mexico", "Philippines": "philippines"}

#: One kind of I-140 petition and one clock a lane: a national interest waiver's premium runs 45 business days and a
#: PERM-based one's 15, so they're never one group.
I140_KINDS = {"perm": rs.PERM_BASED_I140, "niw": ("EB-2 NIW",), "eb1a": ("EB-1A",), "eb1b": ("EB-1B",), "eb1c": ("EB-1C",)}


def _i140_lanes() -> dict[str, dict]:
    out = {}
    for kind, cats in I140_KINDS.items():
        out[f"i140-premium-{kind}"] = rs._s(f"i140-premium-{kind}", "", "i140_receipt", "i140_decided", "i140", "premium",
                                            from_first="i140_premium_on", categories=cats)
        out[f"i140-regular-{kind}"] = rs._s(f"i140-regular-{kind}", "", "i140_receipt", "i140_decided", "i140", "regular",
                                            categories=cats, infer_regular=True if kind == "perm" else None)
    return out


BY_ID = {s["id"]: s for s in rs.STEPS}
#: Which details each step's people are told apart by. A step USCIS decides at a field office goes by office first (it
#: moves the wait most, measured Dec 26 2026: 14 to 23% of it, the category and the country under 5% each); what
#: happens on the way to it, by office alone.
FULL = ("office", "category", "country")
STEP_DETAILS: dict[str, tuple[str, ...]] = {
    "i130": (), **{k: () for k in _i140_lanes()},
    "i485-gc": FULL, "i485-bio": ("office",), "i485-ead": ("office",), "i485-ap": ("office",), "i485-interview": ("office",),
    "interview-gc": ("office",), "gc-card": ("office",),
    "nvc-interview": ("post",), "consular-visa": ("post",), "h1b-premium": (), "h1b-regular": (),
}
STEPS = {**{k: BY_ID[k] for k in STEP_DETAILS if k in BY_ID}, **_i140_lanes()}


def marks(days: Iterable[int]) -> list[int]:
    """For each of MARKS, the fewest days that at least that share of the people took or fewer (nearest rank)."""
    s = sorted(days)
    return [s[max(0, -(-m * len(s) // 100) - 1)] for m in MARKS]


def details(c: dict) -> dict[str, str]:
    """What a case can be matched on, each only when the case says it."""
    country = rs.COUNTRY_LABELS.get(str(c.get("chargeability") or "").strip().lower())
    return {k: v for k, v in {
        "office": c.get("office"), "post": c.get("post"),
        "category": CATEGORY_KEYS.get(c.get("category") or ""), "country": COUNTRY_KEYS.get(country or ""),
    }.items() if v}


def groups_of(c: dict, by: tuple[str, ...]) -> list[str]:
    """Every group a case counts in, as "office:SFV|category:niw": everyone (""), each detail, and the pairs a page asks for."""
    held = details(c)
    one = [f"{k}:{held[k]}" for k in by if k in held]
    pairs = [f"{a}|{b}" for i, a in enumerate(one) for b in one[i + 1:]]
    return ["", *one, *pairs]


def windows_of(end: dt.date, today: dt.date) -> list[str]:
    """When a finished step counts: its calendar quarter and year, and right now's two windows."""
    ago = (today - end).days
    out = [key for key, days in RECENT if ago < days]
    if end.year > today.year - YEARS_BACK:
        out += [f"{end.year}q{(end.month + 2) // 3}", str(end.year)]
    return out


def peers_of(cases: list[dict], step_id: str, today: dt.date) -> dict[str, dict]:
    """One step's groups: {group: {window: [people, days at each of MARKS]}}, with the bars of right now's group."""
    days: dict[tuple[str, str], list[int]] = collections.defaultdict(list)
    posts: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    by = STEP_DETAILS[step_id]
    for c in cases:
        for end, took in rs.spans([c], STEPS[step_id]):
            if end > today:
                continue
            for window in windows_of(end, today):
                posts[window][c.get("post")] += 1
                for group in groups_of(c, by):
                    days[(group, window)].append(took)
    out: dict[str, dict] = {}
    for (group, window), took in sorted(days.items()):
        if len(took) < PEER_FLOOR:
            continue
        # Every consulate together says little when one of them holds most of the cases (most_at in the summaries).
        if not group and "post" in by and max((n for p, n in posts[window].items() if p), default=0) * 2 > len(took):
            continue
        cell = [len(took), marks(took)]
        if window in dict(RECENT):
            bins = rs.histogram(took)
            cell.append([bins["width"], *bins["counts"]])
        out.setdefault(group, {})[window] = cell
    # Right now is one window: the wider one only where the last 6 months hold too few.
    for cells in out.values():
        if "r6" in cells:
            cells.pop("r24", None)
    return out


def step_peers(cases: list[dict], today: dt.date) -> dict[str, dict]:
    """The stored summaries: "peers:employment" and "peers:family", each {"today", "steps": {step: groups}}."""
    out = {}
    for basis in ("employment", "family"):
        own = [c for c in cases if rs.case_basis(c) == basis]
        steps = {}
        for sid in STEPS:
            got = peers_of(own, sid, today)
            if got:
                steps[sid] = got
        out[f"peers:{basis}"] = {"today": today.isoformat(), "steps": steps}
    return out

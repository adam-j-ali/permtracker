"""What usually comes next after each USCIS status, and how long, from the receipts the sample watched move.

For each form and each status in USCIS's own words: how many of the cases we saw leave that status went to each next
status, and the median days from the one to the other. The history load works it out in the same pass as the step
times (scripts/ingest_uscis_sample.py, `history`), into perm_docs 'uscis_sample_next', which the status pages and a
receipt's lookup read (src/lib/uscisNext.ts).

## A move

A receipt's history is its statuses in order (lib_step_times.Visit), each dated by the step times' rule
(lib_step_times.dated). A move is a status followed by a different one. A case counts once for each status it left:
a status that comes back counts its first departure only, and a run of one title is one status. Titles are the site's
one list (scripts/data/status_groups.json, written from src/lib/uscis/statusGroups.ts), matched whatever the casing
and spacing: a move out of a title the list doesn't name isn't counted, and a move into one counts as another status
(""), so no wording reaches a page that the list doesn't hold.

## Timing a move

A move is timed when we watched its status begin (its start is known and we first saw it within ENTRY_SLACK_DAYS of
that start, the step times' rule) and the next status's start is known. Its days are the Eastern days between the two
starts. A move that can't be timed still counts in the shares. The median is the first day by which half of the timed
moves had come, as the step times read theirs.

## Recent moves only

Only moves made in the WINDOW_DAYS up to the newest day count, so the figures follow what USCIS does now rather than
the weight of old history. A move's day is the next status's start, or the day we first saw it.

## Floors

A status shows for a form once MIN_MOVES of its cases moved on (the step times' floor); every form together is one
more entry (form None), so a form too small for its own entry still counts there. A next status is named when at least
REPORT_FLOOR cases went to it and it's among the NEXT_KEEP commonest; the rest are counted together as status "". A
median shows from REPORT_FLOOR timed moves, and only when at least half the moves to that status are timed: the timed
ones began under our watch, so they are the quick end of a status that began before it, and a median over a timed few
would speak for those alone. Shares and their margins are worked out where they're shown, from the counts
(formatShareOf, convex/lib/wilson.ts). Nothing here carries a receipt number.
"""
from __future__ import annotations

import datetime as dt
from collections import Counter
from typing import Callable, Iterable, Iterator, NamedTuple

from lib_days import days_between
from lib_reported_summary import MAX_DAYS, REPORT_FLOOR
from lib_status_groups import USCIS_TITLES
from lib_step_times import ENTRY_SLACK_DAYS, MIN_ELIGIBLE, Visit, dated

WINDOW_DAYS = 90
MIN_MOVES = MIN_ELIGIBLE
NEXT_KEEP = 5
OTHER = ""

_TITLE = {t.lower(): t for t in USCIS_TITLES}


def title_of(status: str | None) -> str | None:
    """USCIS's title as the site's list writes it, whatever the casing and spacing; None for words it doesn't list
    (uscisStatusTitle in src/lib/uscis/statusGroups.ts)."""
    return _TITLE.get(" ".join((status or "").split()).lower())


class Move(NamedTuple):
    """One case leaving one status: the title it left, the one it went to ("" for one the list doesn't name), the
    move's day, and its days when the move is timed."""

    left: str
    to: str
    on: str
    days: int | None


def moves(visits: Iterable[Visit]) -> list[Move]:
    """Every move one receipt's history makes (the module docstring, "A move" and "Timing a move")."""
    visits = visits if isinstance(visits, list) else list(visits)
    if len(visits) < 2:
        return []  # most receipts hold one status: nothing to date, in a pass over millions
    out: list[Move] = []
    done: set[str] = set()
    cur = cur_key = cur_title = None
    for d in dated(visits):
        title = title_of(d.visit.status)
        key = title or " ".join(d.visit.status.split()).lower()
        if cur is None:
            cur, cur_key, cur_title = d, key, title
            continue
        if key == cur_key:
            continue
        if cur_title is not None and cur_title not in done:
            done.add(cur_title)
            days = None
            if cur.start and cur.since is not None and cur.since <= ENTRY_SLACK_DAYS and d.start:
                gap = days_between(cur.start, d.start)
                days = gap if gap is not None and 0 <= gap <= MAX_DAYS else None
            out.append(Move(cur_title, title or OTHER, d.start or d.visit.first_seen, days))
        cur, cur_key, cur_title = d, key, title
    return out


def first_half_day(days: Counter, moves: int | None = None) -> int | None:
    """The first day by which half of the timed moves had come; None under REPORT_FLOOR of them, or when they're under
    half of the `moves` they were drawn from."""
    total = sum(days.values())
    if total < REPORT_FLOOR or (moves is not None and total * 2 < moves):
        return None
    seen = 0
    for day in sorted(days):
        seen += days[day]
        if seen * 2 >= total:
            return day
    return None


class NextStatuses:
    """The moves of every history drawn through `watch`, counted by form, status left and status reached, each by its
    day and its days (-1 untimed), so the window is applied once the newest day is known."""

    def __init__(self) -> None:
        self._counts: dict[tuple[str, str, str], Counter] = {}

    def add(self, history: dict) -> None:
        form = history.get("form") or ""
        if not form:
            return
        for m in moves(history["visits"]):
            c = self._counts.get((form, m.left, m.to))
            if c is None:
                c = self._counts[(form, m.left, m.to)] = Counter()
            c[(m.on, -1 if m.days is None else m.days)] += 1

    def watch(self, histories: Iterable[dict]) -> Iterator[dict]:
        """Each history passed through unchanged, counted on the way: one read of the file feeds the step times too."""
        for h in histories:
            self.add(h)
            yield h

    def figures(self, as_of: str | Callable[[], str]) -> dict:
        """The doc the pages read: each form's statuses (and every form's, form None) with what came next."""
        day = as_of() if callable(as_of) else as_of
        start = (dt.date.fromisoformat(day) - dt.timedelta(days=WINDOW_DAYS)).isoformat() if day else ""
        pooled: dict[tuple[str | None, str], dict[str, list]] = {}
        first = None
        for (form, left, to), c in self._counts.items():
            for (on, days), k in c.items():
                if not (start < on <= day):
                    continue
                first = on if first is None or on < first else first
                for f in (form, None):
                    slot = pooled.setdefault((f, left), {}).setdefault(to, [0, Counter()])
                    slot[0] += k
                    if days >= 0:
                        slot[1][days] += k
        entries = []
        for (form, left), tos in sorted(pooled.items(), key=lambda kv: (kv[0][0] is None, kv[0][0] or "", kv[0][1])):
            total = sum(n for n, _ in tos.values())
            if total < MIN_MOVES:
                continue
            ranked = sorted(tos.items(), key=lambda kv: (-kv[1][0], kv[0]))
            named = [(to, s) for to, s in ranked if to != OTHER and s[0] >= REPORT_FLOOR][:NEXT_KEEP]
            kept = {to for to, _ in named}
            rest = [s for to, s in ranked if to not in kept]
            nxt = [{"status": to, "n": s[0], "timed": sum(s[1].values()), "median": first_half_day(s[1], s[0])}
                   for to, s in named]
            if rest:
                nxt.append({"status": OTHER, "n": sum(s[0] for s in rest),
                            "timed": sum(sum(s[1].values()) for s in rest), "median": None})
            entries.append({"form": form, "status": left, "moves": total,
                            "timed": sum(sum(s[1].values()) for s in tos.values()), "next": nxt})
        return {"as_of": day, "from": first, "days": days_between(first, day) if first else 0, "window": WINDOW_DAYS,
                "floor": MIN_MOVES, "entries": entries}


def summary_lines(doc: dict) -> list[str]:
    """Counts per form for a dry run: the statuses shown, the moves behind them and how many are timed."""
    by_form: dict[str, list[int]] = {}
    for e in doc["entries"]:
        row = by_form.setdefault(e["form"] or "every form", [0, 0, 0])
        row[0] += 1
        row[1] += e["moves"]
        row[2] += e["timed"]
    lines = [f"moves from {doc['from']} to {doc['as_of']} ({doc['days']} days), {len(doc['entries'])} entries"]
    for form, (n, mv, timed) in sorted(by_form.items(), key=lambda kv: -kv[1][1]):
        lines.append(f"{form:>12}  {n:>4} statuses  {mv:>9,} moves  {timed:>9,} timed")
    return lines

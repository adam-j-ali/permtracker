/**
 * "Your employers this week" in the Monday email: what DOL did this week with the cases of the employers someone
 * follows and, for someone managing cases, of the employers on their cases. The same employer-wide moves, in the same
 * words, as the line under a waiting person's road (digestRoads.ts employerWeekLines), which already has its own
 * employer and isn't repeated here. Part of an email the person already gets, never a send of its own.
 *
 * Off until its Privacy Policy line is live: EMPLOYER_WEEK_OPEN=on. Off, no follow or case number is read for it; on, only
 * for an account that allows it (savedFactUses.ts `employerWeek`), read as the email is built and again as it goes. The
 * email never asks: with no answer it's left out.
 */
import type { EmployerMove } from "../../src/lib/employerStages";
import { employerWeekLines } from "./digestRoads";
import { savedFactUseOpen } from "./savedFactUses";

export function employerWeekOpen(): boolean {
  return savedFactUseOpen("employerWeek");
}

/** The employers one email names; past it the newest moves win. */
export const EMPLOYERS_NAMED_MAX = 8;

/** One line per move, the employer that moved last first. Empty when none of them had a move this week. */
export function employersWeek(
  slugs: Iterable<string>,
  moves: ReadonlyMap<string, readonly EmployerMove[]>,
  today: string,
  alreadySaid: ReadonlySet<string> = new Set(),
): string[] {
  const newest = (slug: string) => (moves.get(slug) ?? []).reduce((d, m) => (m.date > d && m.date <= today ? m.date : d), "");
  return [...new Set(slugs)]
    .filter((s) => !alreadySaid.has(s))
    .map((slug) => ({ slug, lines: employerWeekLines(moves.get(slug), today) }))
    .filter((e) => e.lines.length > 0)
    .sort((a, b) => newest(b.slug).localeCompare(newest(a.slug)) || a.slug.localeCompare(b.slug))
    .slice(0, EMPLOYERS_NAMED_MAX)
    .flatMap((e) => e.lines);
}

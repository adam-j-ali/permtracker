/**
 * The sentences that say which rule set a date the app works out. One copy each, read by the case page's hints, the
 * case form's recruitment note and the dashboard's empty board. The numbers are the rules' own constants.
 */
import {
  FILING_WINDOW_CLOSE_DAYS,
  FILING_WINDOW_WAIT_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
  RECRUITMENT_WINDOW_DAYS,
} from "@/lib/perm";
import { formatDays } from "@/lib/format";
import { daysBetween } from "@convex/lib/time";
import { shortDate } from "@convex/lib/months";

/** The filing window when the wage determination's expiry can still close it early. */
export const FILING_WINDOW_RULE_LIMITED = `Opens ${FILING_WINDOW_WAIT_DAYS} days after the last ad. Closes ${FILING_WINDOW_CLOSE_DAYS} days after the first, or sooner when the wage determination expires first.`;

/** The filing window when only the recruitment dates set it. */
export const FILING_WINDOW_RULE = `The filing window opens ${FILING_WINDOW_WAIT_DAYS} days after the last recruitment step, which is the quiet period, and closes ${FILING_WINDOW_CLOSE_DAYS} days after the first recruitment step.`;

export const QUIET_PERIOD_RULE = `The ETA 9089 can be filed once ${FILING_WINDOW_WAIT_DAYS} days have passed since the last mandatory recruitment step, the quiet period, and every step is over.`;

/**
 * Before any recruitment step is entered: the day it has to begin by, with the days left when `count` is asked for. Once
 * that day has passed it says so and what's left to do (20 CFR 656.40(c): file, or begin recruitment, while the
 * determination is valid), never a negative count.
 */
export function recruitmentBeginRule(expires: string, today: string, { count = false }: { count?: boolean } = {}): string {
  const left = daysBetween(today, expires);
  const day = shortDate(expires) ?? expires;
  if (left < 0) {
    return `The PWD expired ${day}, and no recruitment step is entered. If the first one began by then, enter its date. If not, the case needs a new wage determination.`;
  }
  return `Recruitment has to begin by ${day}, when the PWD expires${count ? ` (${left === 0 ? "today" : formatDays(left)})` : ""}.`;
}

/** `firstDay`, when the reader can't see it beside the sentence. */
export const recruitmentCompleteRule = (firstDay?: string) =>
  `Recruitment must be complete within ${RECRUITMENT_WINDOW_DAYS} days of the first recruitment step${firstDay ? ` (${firstDay})` : ""}, leaving a ${FILING_WINDOW_WAIT_DAYS}-day quiet period (${FILING_WINDOW_CLOSE_DAYS} days total).`;

export const BEGAN_INSIDE_RULE =
  "Recruitment began while the PWD was valid, so its expiry no longer limits the filing (20 CFR 656.40(c)).";

export const PWD_LIMITED_RULE = `Recruitment must complete ${PWD_RECRUITMENT_BUFFER_DAYS} days before PWD expires to preserve the filing window.`;

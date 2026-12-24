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

/** The filing window when the wage determination's expiry can still close it early. */
export const FILING_WINDOW_RULE_LIMITED = `Opens ${FILING_WINDOW_WAIT_DAYS} days after the last ad. Closes ${FILING_WINDOW_CLOSE_DAYS} days after the first, or sooner when the wage determination expires first.`;

/** The filing window when only the recruitment dates set it. */
export const FILING_WINDOW_RULE = `The filing window opens ${FILING_WINDOW_WAIT_DAYS} days after the last recruitment step, which is the quiet period, and closes ${FILING_WINDOW_CLOSE_DAYS} days after the first recruitment step.`;

export const QUIET_PERIOD_RULE = `The ETA 9089 can be filed once ${FILING_WINDOW_WAIT_DAYS} days have passed since the last mandatory recruitment step, the quiet period, and every step is over.`;

/** Before recruitment starts; `expires` is the determination's last day, as printed. No full stop: a count may follow. */
export const recruitmentBeginRule = (expires: string) => `Recruitment has to begin by ${expires}, when the PWD expires`;

/** `firstDay`, when the reader can't see it beside the sentence. */
export const recruitmentCompleteRule = (firstDay?: string) =>
  `Recruitment must be complete within ${RECRUITMENT_WINDOW_DAYS} days of the first recruitment step${firstDay ? ` (${firstDay})` : ""}, leaving a ${FILING_WINDOW_WAIT_DAYS}-day quiet period (${FILING_WINDOW_CLOSE_DAYS} days total).`;

export const BEGAN_INSIDE_RULE =
  "Recruitment began while the PWD was valid, so its expiry no longer limits the filing (20 CFR 656.40(c)).";

export const PWD_LIMITED_RULE = `Recruitment must complete ${PWD_RECRUITMENT_BUFFER_DAYS} days before PWD expires to preserve the filing window.`;

/**
 * The days DOL's offices are shut on a weekday: the federal holidays, and the whole days an executive order closed every
 * department (scripts/data/federal_closings.json, each order's own text).
 *
 * An ordered closing isn't a federal holiday, so no PERM deadline moves for it (dates/businessDays.ts keeps those days).
 * It's a day DOL decides almost nothing, by its own file: 5 decisions on Dec 24 2024, 20 on Jan 9 2025, 15 on Dec 24
 * 2025 and 1 on Dec 26 2025, against about 400 on the days around them. USCIS works through some of them (9,963
 * approvals dated Dec 24 2026 in our sample), so its boards keep them.
 */
import closed from '../../../../scripts/data/federal_closings.json' with { type: 'json' };
import { federalHolidayName, isBusinessDay } from './holidays';

const CLOSED_BY_ORDER: ReadonlySet<string> = new Set(closed.closings.map((c) => c.day));

/** Whether federal offices were open on a day: not a weekend, a federal holiday or a day closed by executive order. */
export function federalOfficesOpen(day: string): boolean {
  return isBusinessDay(day) && !CLOSED_BY_ORDER.has(day);
}

/**
 * The ordered closings that stopped LCAs too, by DOL's own file (read Dec 25 2026): 267 decided Dec 5 2018, 36 on
 * Dec 24 2018, 15 on Dec 24 2020, 14 on Dec 24 2024 and 27 on Jan 9 2025, against 840 to 1,900 on the days around them.
 * They went out as usual on the others: 1,881 on Dec 24 2019, 1,457 on Dec 24 2025, 1,537 on Dec 26 2025, and 1,518
 * by our own check on Dec 24 2026. So a closing not named here counts as a day DOL worked them.
 */
const LCAS_STOPPED: ReadonlySet<string> = new Set(['2018-12-05', '2018-12-24', '2020-12-24', '2024-12-24', '2025-01-09']);

/**
 * Whether DOL decides LCAs on a day. Every federal holiday stops them (3 to 223 decided on each of the 22 from Oct 2024 to
 * Sep 2026, against about 1,500 a day: 7 on Dec 25 2025, 12 on Nov 27 2025, 24 on Jul 3 2026, the day July 4 was kept).
 */
export function isLcaWorkday(day: string): boolean {
  return isBusinessDay(day) && !LCAS_STOPPED.has(day);
}

/** What shut DOL on a weekday, short: "Christmas Day", "Day off by executive order", or null when it was open. */
export function dolClosedName(day: string): string | null {
  return federalHolidayName(day) ?? (CLOSED_BY_ORDER.has(day) ? 'Day off by executive order' : null);
}

/** The same for a sentence after "It was": "Christmas Day, a federal holiday", "a day off by executive order". */
export function dolClosedWords(day: string): string | null {
  const holiday = federalHolidayName(day);
  if (holiday) return `${holiday}, a federal holiday`;
  return CLOSED_BY_ORDER.has(day) ? 'a day off by executive order' : null;
}

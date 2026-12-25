/**
 * The days DOL's offices are shut on a weekday: the federal holidays, and the whole days an executive order closed every
 * department (scripts/data/federal_closings.json, each order's own text).
 *
 * An ordered closing isn't a federal holiday, so no PERM deadline moves for it (dates/businessDays.ts keeps those days).
 * It's a day DOL decides almost nothing, by its own file: 5 decisions on Dec 24 2024, 20 on Jan 9 2025, 15 on Dec 24
 * 2025 and 1 on Dec 26 2025, against about 400 on the days around them. USCIS works through some of them (9,963
 * approvals dated Dec 24 2026 in our sample), so its boards keep them.
 */
import closed from '../../../../scripts/data/federal_closings.json';
import { federalHolidayName, isBusinessDay } from './holidays';

const CLOSED_BY_ORDER: ReadonlySet<string> = new Set(closed.closings.map((c) => c.day));

/** Whether federal offices were open on a day: not a weekend, a federal holiday or a day closed by executive order. */
export function federalOfficesOpen(day: string): boolean {
  return isBusinessDay(day) && !CLOSED_BY_ORDER.has(day);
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

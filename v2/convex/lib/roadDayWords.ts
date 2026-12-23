/**
 * What a reminder calls the days on a DACA, TPS or asylum case it may name (./roadDays.ts has the rules), and the one
 * plain line it adds about each. Kept apart from the rules so the reminder's own helpers import nothing else.
 */
export const ROAD_DAY_TYPES = ["daca_renewal_opens", "daca_ends", "tps_reregistration_closes", "asylum_work_permit_opens"] as const;
export type RoadDayType = (typeof ROAD_DAY_TYPES)[number];

export const ROAD_DAY_LABELS: Record<RoadDayType, string> = {
  daca_renewal_opens: "Recommended DACA renewal window opens",
  daca_ends: "DACA ends",
  tps_reregistration_closes: "TPS re-registration closes",
  asylum_work_permit_opens: "Day 150 on your asylum clock",
};

export const ROAD_DAY_NOTES: Record<RoadDayType, string> = {
  daca_renewal_opens: "USCIS recommends filing a renewal 120 to 150 days before your DACA ends. Filing earlier won't bring a faster decision, it says.",
  daca_ends: "This is the end date you saved from your approval notice. If you've filed your renewal, add the day you filed to your case.",
  tps_reregistration_closes: "This is the last day of the window in your country's newest Federal Register notice on our site. Check USCIS's page for your country before you file.",
  asylum_work_permit_opens:
    "You can apply for a work permit from this day only if nothing stopped your clock, and an application filed before day 150 is too early. Check your day count with USCIS or the immigration court first.",
};

/** What the calendar page alone also shows for a TPS case: the window's first day, and the day the country's TPS ends. */
export const CALENDAR_ROAD_DAY_TYPES = [...ROAD_DAY_TYPES, "tps_reregistration_opens", "tps_ends"] as const;
export type CalendarRoadDayType = (typeof CALENDAR_ROAD_DAY_TYPES)[number];

export const CALENDAR_ROAD_DAY_NOTES: Record<CalendarRoadDayType, string> = {
  ...ROAD_DAY_NOTES,
  tps_reregistration_opens: "This is the first day of the window in your country's newest Federal Register notice on our site. Check USCIS's page for your country before you file.",
  tps_ends: "This is the day the government's notice, or a court's order after it, ends TPS for your country. A court can move it, so check USCIS's page for your country.",
};

export function isRoadDayType(type: string): type is RoadDayType {
  return (ROAD_DAY_TYPES as readonly string[]).includes(type);
}

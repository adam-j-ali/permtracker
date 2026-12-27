import { describe, expect, it } from "vitest";

import { extractCalendarEvents, getDefaultCalendarPreferences } from "@convex/lib/calendarEventExtractor";
import { formatEventTitle } from "@convex/lib/calendarHelpers";
import type { CaseDataForCalendar } from "@convex/lib/calendarTypes";
import { extractActiveDeadlines } from "@convex/lib/perm/deadlines";
import { OWN_CASE_DEADLINE_LABELS } from "@convex/lib/perm/deadlines/ownCaseWords";
import { datesOf } from "@/components/greenCard/YourDates";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";

/** One step in, the second ad to be a journal's: every start-by day and the window's close are ahead. */
const CASE = {
  _id: "c1", employerName: "", beneficiaryIdentifier: "", caseStatus: "recruitment", progressStatus: "working", calendarSyncEnabled: true,
  pwdDeterminationDate: "2026-06-01", pwdExpirationDate: "2027-05-31", jobOrderStartDate: "2026-09-01",
  isProfessionalOccupation: true, sundayAdSecondInJournal: true,
};
const TODAY = "2026-09-10";
const deadlines = extractActiveDeadlines(CASE as never, TODAY);
/** Words only a case manager reads: an order to take the step, or the form by its number. */
const FIRM_WORDS = /\bby$|ETA|PWD|\bwindow\b/;

describe("a waiting person's PERM deadlines, in their own words", () => {
  const home = datesOf({ overdue: deadlines, thisWeek: [], thisMonth: [], later: [] } as never).map((d) => d.label);
  const titles = (ownCase: boolean) =>
    extractCalendarEvents(CASE as unknown as CaseDataForCalendar, { ...getDefaultCalendarPreferences(), ownCase }, TODAY).events.map(formatEventTitle);
  const page = caseToCalendarEvents({ ...CASE, ownCase: true } as never, new Date(`${TODAY}T12:00:00`)).map((e) => e.title);

  it("words them the same on the home, the calendar and Google's copy, and none as an order", () => {
    expect(home.length).toBeGreaterThan(2);
    for (const said of [home, titles(true)]) {
      expect(said).toEqual(expect.arrayContaining([OWN_CASE_DEADLINE_LABELS.notice_of_filing_start_deadline, "Last day for the journal ad"]));
      expect(said.filter((label) => FIRM_WORDS.test(label))).toEqual([]);
    }
    expect(page).toEqual(expect.arrayContaining(home));
  });

  it("leaves a case manager's as they were", () => {
    expect(titles(false)).toEqual(expect.arrayContaining(["Start notice of filing by", "Professional journal ad by"]));
  });
});

/**
 * The calendar's phone list (Dec 14 2026): it counted from today, so an open deadline already past (a late RFI
 * response) never showed on a phone while the month grid marked it "Late"; and under "Job order end: Atlas" it printed
 * "Atlas" again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { CalendarMobileList } from "../CalendarMobileList";
import { createCalendarEvent, type CalendarEvent } from "@/lib/calendar/types";
import type { CaseDataMap } from "../CalendarView";

const day = (iso: string) => new Date(`${iso}T00:00:00`);
const event = (o: { id: string; title: string; date: string; type: CalendarEvent["deadlineType"]; days: number }) =>
  createCalendarEvent({
    id: o.id,
    title: o.title,
    start: day(o.date),
    end: day(o.date),
    allDay: true,
    caseId: "case-1" as CalendarEvent["caseId"],
    deadlineType: o.type,
    stage: "eta9089",
    isFilingWindow: false,
    daysUntil: o.days,
    employerName: "Atlas Construction",
    positionTitle: "Civil Engineer",
  });

const cases: CaseDataMap = new Map([
  ["case-1", { employerName: "Atlas Construction", beneficiaryIdentifier: "Omar Haddad", positionTitle: "Civil Engineer", caseStatus: "eta9089" }],
]);

describe("CalendarMobileList", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("leads with an open deadline already late, and leaves out a recorded date that passed", () => {
    render(
      <CalendarMobileList
        caseDataMap={cases}
        events={[
          event({ id: "late", title: "RFI response due: Atlas Construction", date: "2026-12-10", type: "rfiDue", days: -4 }),
          event({ id: "done", title: "Notice end: Atlas Construction", date: "2026-12-07", type: "noticeOfFilingEnd", days: -7 }),
          event({ id: "soon", title: "Job order end: Atlas Construction", date: "2026-12-20", type: "jobOrderEnd", days: 6 }),
        ]}
      />,
    );
    const groups = screen.getAllByRole("region");
    expect(groups[0]).toHaveAccessibleName("Late");
    expect(within(groups[0]!).getByRole("button", { name: /^RFI response due/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Notice end/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Job order end/ })).toBeInTheDocument();
  });

  it("names the next dates when the coming month holds none", () => {
    render(
      <CalendarMobileList
        events={[event({ id: "far", title: "ETA 9089 filing window closes: Atlas", date: "2027-03-31", type: "filing_window_closes", days: 99 })]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Nothing in the next 30 days. Next up" })).toBeInTheDocument();
    expect(screen.getByText(/Mar 31, 2027/)).toBeInTheDocument();
    expect(screen.queryByText("No upcoming deadlines")).toBeNull();
  });

  it("names the person, then the job, under a title that already ends with the employer", () => {
    render(
      <CalendarMobileList
        caseDataMap={cases}
        events={[event({ id: "soon", title: "Job order end: Atlas Construction", date: "2026-12-20", type: "jobOrderEnd", days: 6 })]}
      />,
    );
    expect(screen.getByRole("button")).toHaveTextContent("Omar Haddad, Civil Engineer");
    expect(screen.getAllByText("Atlas Construction")).toHaveLength(1);
  });
});

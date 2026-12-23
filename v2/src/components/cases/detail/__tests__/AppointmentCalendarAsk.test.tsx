/** Whether an asylum or I-130 appointment may go on a calendar is asked only where a yes would put one there. */
import { render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ ask: true, feeds: [] as { caseId: string; onSince: number | null }[] }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) =>
    args === "skip" ? undefined : getFunctionName(ref) === "calendarFeeds:listMine" ? state.feeds : [{ use: "appointments", on: false, ask: state.ask }],
  useMutation: () => vi.fn(),
}));

import { AppointmentCalendarAsk } from "../AppointmentCalendarAsk";

const ASYLUM = { caseBasis: "asylum", asylumInterviewDate: "2099-02-01", calendarSyncEnabled: true };
const ON = { googleCalendarConnected: true, calendarSyncEnabled: true, calendarSyncBiometrics: true, calendarSyncInterviews: true };
const asks = (caseData: Record<string, unknown>, profile: Record<string, boolean> | null) => {
  const { unmount } = render(<AppointmentCalendarAsk caseId="c1" caseData={caseData} profile={profile} />);
  const shown = screen.queryByRole("group") !== null;
  unmount();
  return shown;
};

describe("AppointmentCalendarAsk", () => {
  it("asks on a case holding an appointment that a connected calendar would get", () => {
    expect(asks(ASYLUM, ON)).toBe(true);
    expect(asks({ caseBasis: "family", i130InterviewDate: "2099-02-01" }, ON)).toBe(true);
    state.feeds = [{ caseId: "c1", onSince: 1 }];
    expect(asks(ASYLUM, { ...ON, googleCalendarConnected: false })).toBe(true);
    state.feeds = [];
  });

  it("asks nothing with no calendar, the switch off, no such appointment, a decided case or an answer given", () => {
    expect(asks(ASYLUM, null)).toBe(false);
    expect(asks(ASYLUM, { ...ON, googleCalendarConnected: false })).toBe(false);
    expect(asks({ ...ASYLUM, calendarSyncEnabled: false }, ON)).toBe(false);
    expect(asks(ASYLUM, { ...ON, calendarSyncInterviews: false })).toBe(false);
    expect(asks({ ...ASYLUM, asylumDecisionDate: "2026-01-01" }, ON)).toBe(false);
    expect(asks({ caseBasis: "employment", i485InterviewDate: "2099-02-01" }, ON)).toBe(false);
    state.ask = false;
    expect(asks(ASYLUM, ON)).toBe(false);
    state.ask = true;
  });
});

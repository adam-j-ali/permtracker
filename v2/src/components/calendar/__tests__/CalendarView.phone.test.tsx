/** A phone's calendar: a square too narrow for a name says how many entries a day has, and a tap opens them. */
import { expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithProviders } from "../../../../test-utils/render-utils";
import { createCalendarEvent } from "@/lib/calendar/types";
import type { Id } from "@convex/_generated/dataModel";
import { CalendarView } from "../CalendarView";

vi.mock("@/hooks/useIsMobile", () => ({ MOBILE_BREAKPOINT: 768, useIsMobile: () => true }));

const due = (id: string, daysUntil: number, day = new Date(2026, 11, 6)) => {
  return createCalendarEvent({
    id, title: `ETA window closes: ${id} LLC`, start: day, end: day, allDay: true, caseId: id as Id<"cases">,
    deadlineType: "filingWindowCloses", stage: "eta9089", isFilingWindow: true, daysUntil, employerName: `${id} LLC`,
  });
};

it("counts a day's entries in the month, and opens the day on a tap", async () => {
  const user = userEvent.setup();
  renderWithProviders(<CalendarView events={[due("a", -3), due("b", 40)]} defaultDate={new Date(2026, 11, 15)} forceViewMode="calendar" />);
  expect(screen.queryByRole("link", { name: /ETA window closes/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Sunday, December 6 2 entries, late or due within a week" }));
  expect(screen.getByRole("button", { name: "Sunday, December 6, 2026" })).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: /ETA window closes/ })).toHaveLength(2);
});

it("names a week's entries under their day, steps a week at a time and says when one is empty", async () => {
  const user = userEvent.setup();
  renderWithProviders(<CalendarView events={[due("a", -3), due("b", 40, new Date(2027, 0, 15))]} defaultDate={new Date(2026, 11, 8)} defaultView="week" forceViewMode="calendar" />);
  expect(screen.getByRole("button", { name: "Dec 6 - Dec 12, 2026" })).toBeInTheDocument();
  const sunday = screen.getByRole("heading", { name: "Sun 6" }).closest("section")!;
  expect(within(sunday).getByRole("link", { name: /ETA window closes/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("Nothing due in the week of Dec 13, 2026. The next deadline is Jan 15, 2027.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Previous" }));
  await user.click(screen.getByRole("button", { name: "Sun 6" }));
  expect(screen.getByRole("button", { name: "Sunday, December 6, 2026" })).toBeInTheDocument();
});

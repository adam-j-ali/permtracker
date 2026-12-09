import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { createCalendarEvent } from "@/lib/calendar/types";
import type { Id } from "@convex/_generated/dataModel";
import { RENEWAL_DEADLINE_NOTES } from "@/lib/perm";
import { CalendarEventPopover } from "../CalendarEventPopover";

vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const event = (deadlineType: "eadRenewalOpens" | "eadExpires") =>
  createCalendarEvent({
    id: `e-${deadlineType}`,
    title: "Work permit renewal opens: Acme",
    start: new Date(2027, 1, 1),
    end: new Date(2027, 1, 1),
    allDay: true,
    caseId: "case123" as Id<"cases">,
    deadlineType,
    stage: "i485",
    isFilingWindow: false,
    daysUntil: 54,
    employerName: "Acme",
    caseStatus: "i485",
  });

/** A pending I-485's work permit renewal on the calendar: its popover says why the day falls where it does. */
describe("a work permit date's popover", () => {
  it("gives USCIS's 180 and 90 days under the renewal's first day, the form name kept whole", () => {
    render(<CalendarEventPopover event={event("eadRenewalOpens")} isOpen onClose={vi.fn()} />);
    const note = screen.getByTestId("deadline-note");
    expect(note.textContent).toBe(RENEWAL_DEADLINE_NOTES.ead_renewal_opens);
    expect(note.textContent).toMatch(/180 days before the card expires, and says to file at least 90 days before/);
    expect(screen.getByText("I-765").className).toMatch(/whitespace-nowrap/);
  });

  it("gives no note under the card's expiry: USCIS sets no window for it", () => {
    render(<CalendarEventPopover event={event("eadExpires")} isOpen onClose={vi.fn()} />);
    expect(screen.queryByTestId("deadline-note")).not.toBeInTheDocument();
  });
});

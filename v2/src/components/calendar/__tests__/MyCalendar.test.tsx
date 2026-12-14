import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import type { RoadWindow } from "@/lib/caseRoadView";

// The road's estimate is read from the server's figures (useRoadWindow); none unless a test sets one.
const estimate = vi.hoisted(() => ({ current: null as RoadWindow | null }));
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: (_c: unknown, enabled = true) => (enabled ? estimate.current : null) }));

const { MyCalendar, googleCalendarHref } = await import("../MyCalendar");

const ROAD = {
  caseBasis: "employment",
  ebCategory: "EB-3-professional",
  greenCardPath: "adjustment",
  i140ApprovalDate: "2026-05-01",
  i485FilingDate: "2026-06-01",
  i485InterviewDate: "2027-01-15",
};

describe("the waiting side's calendar", () => {
  it("puts what's coming up first, counted in days, with a link to add it to the person's own calendar", () => {
    render(<MyCalendar caseData={ROAD} today="2026-12-09" onShowAll={() => {}} />);
    const coming = screen.getByRole("region", { name: "Coming up" });
    expect(within(coming).getByText("In 37 days")).toBeInTheDocument();
    expect(within(coming).getByText("January 15, 2027")).toBeInTheDocument();
    const link = within(coming).getByRole("link", { name: /Add to Google Calendar/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("href")).toContain("dates=20270115%2F20270116");
  });

  it("lists what already happened newest first, under one heading a year", () => {
    render(<MyCalendar caseData={ROAD} today="2026-12-09" onShowAll={() => {}} />);
    const past = screen.getByRole("region", { name: "Already happened" });
    const years = within(past).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(years).toEqual(["2026"]);
  });

  it("shows when the step is likely decided as a window marked an estimate, never a day to add to a calendar", () => {
    // Arrange: a PERM at DOL, likely decided in a window that opens next week
    estimate.current = { step: "perm", from: "2026-12-18", to: "2027-02-09", source: "estimate" };
    const perm = { caseBasis: "employment", caseStatus: "eta9089", eta9089FilingDate: "2026-04-14" };
    try {
      // Act
      const { container } = render(<MyCalendar caseData={perm} today="2026-12-09" onShowAll={() => {}} />);
      // Assert
      const card = container.querySelector("[data-likely-window]") as HTMLElement;
      expect(card).toHaveTextContent("Dec 18, 2026 to Feb 9, 2027");
      expect(card).toHaveTextContent("PERM: likely decided");
      expect(card).toHaveTextContent("An estimate, not a set day");
      expect(within(card).queryByRole("link", { name: /Add to Google Calendar/ })).toBeNull();
    } finally {
      estimate.current = null;
    }
  });

  it("builds an all-day event that ends the next day", () => {
    expect(googleCalendarHref({ label: "Interview", step: "I-485", date: "2026-12-31" })).toContain("dates=20261231%2F20270101");
  });
});

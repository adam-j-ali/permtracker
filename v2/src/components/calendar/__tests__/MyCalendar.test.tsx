import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { MyCalendar, googleCalendarHref } from "../MyCalendar";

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

  it("lists what already happened newest first, under its month", () => {
    render(<MyCalendar caseData={ROAD} today="2026-12-09" onShowAll={() => {}} />);
    const past = screen.getByRole("region", { name: "Already happened" });
    const months = within(past).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(months).toEqual(["June 2026", "May 2026"]);
  });

  it("builds an all-day event that ends the next day", () => {
    expect(googleCalendarHref({ label: "Interview", step: "I-485", date: "2026-12-31" })).toContain("dates=20261231%2F20270101");
  });
});

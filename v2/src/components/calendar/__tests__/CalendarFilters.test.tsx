import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { LATER_DECISION_EVENTS, STAGE_COLORS } from "@/lib/calendar/types";
import { CalendarFilters } from "../CalendarFilters";

vi.mock("convex/react", () => ({
  useMutation: () => Object.assign(vi.fn(), { withOptimisticUpdate: () => vi.fn() }),
}));

const base = {
  allCases: [],
  hiddenCases: [],
  hiddenDeadlineTypes: [],
  showCompleted: false,
  onShowCompletedChange: vi.fn(),
  showClosed: false,
  onShowClosedChange: vi.fn(),
};

/** The compact legend's stage names, in order. */
const legendNames = () => [...document.querySelectorAll("span.font-semibold")].map((s) => s.textContent);

/**
 * The calendar's filters and legend: a pending I-485's work permit and travel document dates are filtered with the
 * green card's appointments, and the legend names the green card's colour once a case has a date past the petition.
 */
describe("the calendar's filters and legend", () => {
  it("offers the work permit and travel document kinds under Green card, each by the central list's name", async () => {
    const user = userEvent.setup();
    render(<CalendarFilters {...base} />);
    await user.click(screen.getByTestId("toggle-filters-btn"));
    const group = screen.getByTestId("filter-group-green-card");
    for (const kind of ["eadRenewalOpens", "eadExpires", "apExpires"]) {
      expect(group.querySelector(`[data-testid="filter-checkbox-${kind}"]`)).not.toBeNull();
    }
    expect(group.textContent).toContain("Work permit renewal opens");
    expect(group.textContent).toContain("Work permit card expires");
    expect(group.textContent).toContain("Travel document expires");
    // A later decision's own filter waits for its switch (convex/lib/laterDecisions.ts).
    expect(document.querySelectorAll(Object.values(LATER_DECISION_EVENTS).map((t) => `[data-testid="filter-checkbox-${t}"]`).join())).toHaveLength(LATER_DECISIONS_OPEN ? 4 : 0);
  });

  it("names the green card's colour in the legend only when a case has a date past the petition", () => {
    const { unmount } = render(<CalendarFilters {...base} />);
    expect(legendNames()).not.toContain("Green card");
    unmount();
    render(<CalendarFilters {...base} hasGreenCardStage />);
    expect(legendNames()).toContain("Green card");
    const swatch = screen.getByText("Green card").closest("div")?.querySelector("[aria-hidden='true']") as HTMLElement;
    expect(swatch.style.backgroundColor).not.toBe("");
    // The I-485's own colour, the one its events are drawn in.
    const probe = document.createElement("div");
    probe.style.backgroundColor = STAGE_COLORS.i485;
    expect(swatch.style.backgroundColor).toBe(probe.style.backgroundColor);
  });
});

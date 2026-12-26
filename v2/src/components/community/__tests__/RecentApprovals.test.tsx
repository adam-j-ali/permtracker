import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RECENT_MIN, RECENT_STEPS, recentApprovals, type TimelineRecord } from "@/lib/communityTimeline";

import { RecentApprovals } from "../TimelineBoard";

/** The week's approvals: the window in words, a count at or over the floor, one line for the steps under it, and the ask. */
const rec = (over: Partial<TimelineRecord>): TimelineRecord => ({ public: true, updatedAt: 1, ...over });

describe("approvals reported this week", () => {
  it("boxes a step at or over the floor, and names the rest in one line", () => {
    const rows = Array.from({ length: RECENT_MIN + 1 }, (_, i) => rec({ eadOn: `2026-11-1${3 + i}` }));
    render(<RecentApprovals recent={recentApprovals(rows, "2026-11-18")!} atLeast />);
    expect(screen.getByRole("heading", { name: "Approvals reported this week" })).toBeTruthy();
    expect(screen.getByText("Nov 12 to Nov 18, by the dates people added.")).toBeTruthy();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent?.trim());
    expect(items).toEqual([`Work permits (EAD) ${RECENT_MIN} or more`]);
    const few = document.body.textContent ?? "";
    expect(few).toContain(`Fewer than ${RECENT_MIN} people each: Travel documents (advance parole), Green cards, I-140 approvals, H-4 work permits.`);
    // With one count printed, the ask to add a date isn't needed.
    expect(screen.queryByText(/is how a wave shows here/)).toBeNull();
  });

  it("asks for dates when no step has reached the floor", () => {
    render(<RecentApprovals recent={recentApprovals([], "2026-11-18")!} />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    for (const step of RECENT_STEPS) expect(document.body.textContent).toContain(step.label);
    expect(screen.getByText(/Adding the date is how a wave shows here\./)).toBeTruthy();
  });
});

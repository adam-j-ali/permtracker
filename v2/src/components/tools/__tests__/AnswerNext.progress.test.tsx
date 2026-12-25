import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { AnswerDate } from "../AnswerNext";

const date = "November 23, 2026";

/**
 * Under a pending case's estimated date: the days left and the share of the estimated wait behind it, as a bar and a
 * sentence. Both come from the estimate, so they always call themselves an estimate.
 */
describe("the days left under an estimated decision", () => {
  it("draws the wait passed as a named bar and says the days left and the share in words", () => {
    render(<AnswerDate date={date} progress={{ daysLeft: 11, daysPassed: 272, totalDays: 283, passedPct: 96 }} />);
    expect(screen.getByText("Likely decided around")).toBeInTheDocument();
    expect(screen.getByText(date)).toBeInTheDocument();
    expect(screen.getByText("About 11 days left.")).toBeInTheDocument();
    expect(screen.getByText("96% of the estimated wait has passed.")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "272 of an estimated 283 days have passed" })).toBeInTheDocument();
  });

  it("counts one day as a day, and the day itself as today", () => {
    const { rerender } = render(<AnswerDate date={date} progress={{ daysLeft: 1, daysPassed: 282, totalDays: 283, passedPct: 99 }} />);
    expect(screen.getByText("About 1 day left.")).toBeInTheDocument();
    rerender(<AnswerDate date={date} progress={{ daysLeft: 0, daysPassed: 283, totalDays: 283, passedPct: 99 }} />);
    expect(screen.getByText("Estimated for today.")).toBeInTheDocument();
  });

  it("draws nothing without a count", () => {
    render(<AnswerDate date={date} progress={null} />);
    expect(screen.queryByText(/of the estimated wait has passed/)).toBeNull();
    expect(screen.queryByRole("img", { name: /days have passed/ })).toBeNull();
  });
});

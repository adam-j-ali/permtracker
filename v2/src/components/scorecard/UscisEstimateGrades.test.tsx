import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MIN_GRADED as FLOOR } from "@convex/lib/estimateTotals";
import { MIN_GRADED } from "@/lib/scorecard/score";
import { UscisEstimateGrades } from "./UscisEstimateGrades";

const row = { group: "i140" as const, recorded: 41, graded: null, exceptions: 0, grade: null, readableOn: "2027-05-01" };

describe("the I-140 and I-485 estimates on the scorecard", () => {
  it("prints no share before enough are graded: a count and the day it can be read", () => {
    expect(FLOOR).toBe(MIN_GRADED);
    render(<UscisEstimateGrades totals={{ on: "2027-03-01", rows: [row] }} />);
    expect(screen.getByText(/Enough ranges will have ended by May 1, 2027 at the soonest/)).toBeInTheDocument();
    expect(screen.getByText(/fewer than 10/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/%/);
  });

  it("prints the share over every graded range, the undecided in it", () => {
    render(<UscisEstimateGrades totals={{ on: "2027-03-01", rows: [{ ...row, graded: 40, readableOn: null, grade: { inside: 20, early: 5, late: 5, undecided: 10 } }] }} />);
    expect(screen.getByText(/^50%: 20 inside, 5 before it, 5 after it, 10 with no decision yet/)).toBeInTheDocument();
  });

  it("draws nothing with nothing recorded", () => {
    expect(render(<UscisEstimateGrades totals={null} />).container.innerHTML).toBe("");
    expect(render(<UscisEstimateGrades totals={{ on: "2027-03-01", rows: [] }} />).container.innerHTML).toBe("");
  });
});

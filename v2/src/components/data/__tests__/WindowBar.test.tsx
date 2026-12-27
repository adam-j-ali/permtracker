import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { stageFill } from "../ExpectedSign";
import { WindowBar } from "../WindowBar";

const TODAY = "2026-12-27";
const fills = (w: { from: string; to: string; opens?: string }) => {
  const { container } = render(<WindowBar w={{ started: "2026-01-05", likely: null, ...w }} today={TODAY} />);
  return [...container.querySelectorAll<HTMLElement>("[style*=background]")].map((e) => e.style.background);
};

describe("WindowBar", () => {
  it("takes its stage's colour as the days get near", () => {
    expect(fills({ from: "2027-06-01", to: "2027-07-01", opens: "2027-06-01" })).toEqual([stageFill(null)]);
    expect(fills({ from: "2027-01-10", to: "2027-02-01", opens: "2027-01-10" })).toEqual([stageFill("soon")]);
    expect(fills({ from: "2026-12-28", to: "2027-01-20", opens: "2026-12-28" })).toEqual([stageFill("any-day")]);
  });

  it("fills the days since a window that's over, and leaves the window its own shade", () => {
    expect(fills({ from: "2026-11-01", to: "2026-12-01" })).toEqual([stageFill("late"), stageFill(null)]);
  });
});

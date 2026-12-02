import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { StepFigure } from "@/lib/reportedSummary";
import { StepFigures } from "../StepFigures";

/**
 * The step list draws a bar only for a step with its median and middle half. A page that hands it a thin step (the
 * Ciudad Juarez consulate page, Dec 1 2026: a step with cases but no median broke the production build) still renders.
 */
const step = (id: string, over: Partial<StepFigure> = {}): StepFigure => ({
  id,
  label: `Step ${id}`,
  group: "consular",
  verified: false,
  n: 40,
  windowDays: 183,
  median: 60,
  p25: 40,
  p75: 90,
  before: null,
  allTime: 40,
  months: [],
  ...over,
});

describe("StepFigures", () => {
  it("draws the steps with a median and leaves out one without, instead of failing", () => {
    const { container } = render(<StepFigures steps={[step("a"), step("b", { median: null, p25: null, p75: null, n: 3 })]} />);
    const rows = container.querySelectorAll("ul[aria-label] > li, ul[aria-label] > details, ul[aria-label] > *");
    expect(rows.length).toBeGreaterThan(0);
    expect(container.textContent).toContain("Step a");
    expect(container.textContent).not.toContain("Step b");
  });

  it("draws nothing when no step has a median", () => {
    const { container } = render(<StepFigures steps={[step("b", { median: null, p25: null, p75: null })]} />);
    expect(container.innerHTML).toBe("");
  });
});

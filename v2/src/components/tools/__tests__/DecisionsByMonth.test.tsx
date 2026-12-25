import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DecisionsByMonth, everyMonth } from "../DecisionsByMonth";

const POINTS = [
  { month: "2025-09", decisions: 100 },
  { month: "2025-12", decisions: 80 },
  { month: "2025-11", decisions: 0 },
];

describe("DOL's decisions by month", () => {
  it("keeps the place of a month the files hold nothing for", () => {
    expect(everyMonth(POINTS)).toEqual([
      { month: "2025-09", decisions: 100 },
      { month: "2025-10", decisions: 0 },
      { month: "2025-11", decisions: 0 },
      { month: "2025-12", decisions: 80 },
    ]);
    expect(everyMonth([])).toEqual([]);
  });

  it("draws green columns, and nothing at all for a month without a decision", () => {
    const { container } = render(<DecisionsByMonth points={POINTS} />);
    const slots = [...container.querySelectorAll("[data-tip]")];
    expect(slots.map((s) => s.childElementCount)).toEqual([1, 0, 0, 1]);
    expect(container.querySelectorAll(".bg-chart-green")).toHaveLength(2);
    expect(slots[1]!.getAttribute("data-tip")).toContain("October 2025\n0 decisions");
  });
});

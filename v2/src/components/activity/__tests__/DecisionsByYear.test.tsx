import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { decidedMonths } from "@/lib/decidedByYear";
import { DecisionsByYear } from "../DecisionsByYear";

const RECORD = [
  { date: "2023-10-02", total: 10 },
  { date: "2024-09-30", total: 20 },
  { date: "2025-03-03", total: 90 },
  { date: "2025-09-30", total: 10 },
  { date: "2025-12-01", total: 4 },
];
const chart = () => render(<DecisionsByYear months={decidedMonths([RECORD])} from="2023-10-02" through="2025-12-01" />);

describe("DecisionsByYear", () => {
  it("draws a column a fiscal year and says the year still filling is so far", () => {
    const { container } = chart();
    const tips = [...container.querySelectorAll("[data-tip]")].map((t) => t.getAttribute("data-tip"));
    expect(tips).toHaveLength(3);
    expect(tips[1]).toContain("FY2025\n100 decided");
    expect(tips[2]).toContain("FY2026 so far\n4 decided");
  });

  it("opens a year's months from a tap on its column or from the box", () => {
    const { container } = chart();
    fireEvent.click([...container.querySelectorAll("[data-tip]")][1]!);
    expect(screen.getByRole("img", { name: /each month of FY2025/ })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-tip]")).toHaveLength(12);
    expect(container.textContent).toContain("The busiest month was March 2025, with 90.");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
    expect(container.querySelectorAll("[data-tip]")).toHaveLength(3);
  });
});

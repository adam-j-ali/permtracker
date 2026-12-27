import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { wageNote } from "@/lib/wageFormat";

import { YearlyPayNote } from "../YearlyPayNote";

describe("YearlyPayNote", () => {
  it("says the sentence beside a wage that can't be pay for its unit", () => {
    const { container } = render(<YearlyPayNote wage={100000} unit="Month" />);
    expect(container.textContent).toBe(wageNote(100000, "Month")!.note);
  });

  it("is short in a table cell, with the sentence on hover", () => {
    const { container } = render(<YearlyPayNote wage={95000} unit="HOUR" short />);
    const span = container.querySelector("span");
    expect(span?.textContent).toBe("looks like yearly pay");
    expect(span?.getAttribute("title")).toBe(wageNote(95000, "HOUR")!.note);
  });

  it("says when a yearly figure is outside the range wages are compared in, however DOL printed it", () => {
    for (const [wage, unit] of [[4_500_055_000, "YEAR"], [1_900_000, "YEAR"], [45, null], [722, "HOUR"]] as const) {
      expect(render(<YearlyPayNote wage={wage} unit={unit} short />).container.textContent, `${wage} ${unit}`).toBe("outside the range we compare");
    }
    expect(wageNote(45, null)!.note).toContain("$10,000 to $1,500,000 a year");
  });

  it("renders nothing for an ordinary wage", () => {
    expect(render(<YearlyPayNote wage={52} unit="HOUR" />).container.textContent).toBe("");
    expect(render(<YearlyPayNote wage={180000} unit="YEAR" short />).container.textContent).toBe("");
  });
});

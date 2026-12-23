import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { parseCaseNumber } from "@/lib/permCaseNumber";
import { CaseNumberPlate } from "../CaseNumberPlate";

const parsed = parseCaseNumber("G-100-26125-868956")!;

describe("CaseNumberPlate", () => {
  it("reads the middle digits as a date, in English", () => {
    const { container } = render(<CaseNumberPlate parsed={parsed} />);
    expect(screen.getByText("Day of year")).toBeInTheDocument();
    expect(container.textContent).toContain("The middle five digits are a date: day 125 of 2026, which is May 5, 2026.");
    expect(container.textContent).toContain("The G is PERM");
  });

  it("states a disagreement with DOL's record instead of hiding it", () => {
    const { container } = render(<CaseNumberPlate parsed={parsed} recordedFilingDate="2026-05-06" />);
    expect(container.textContent).toContain("DOL's own record gives another filing day, May 6, 2026, and the record");
  });

  it("explains a number that carries the day after an evening filing", () => {
    const { container } = render(<CaseNumberPlate parsed={parsed} recordedFilingDate="2026-05-04" />);
    expect(container.textContent).toContain("It was filed the evening before, on May 4, 2026: DOL's numbers move");
    expect(container.textContent).not.toContain("another filing day");
  });
});

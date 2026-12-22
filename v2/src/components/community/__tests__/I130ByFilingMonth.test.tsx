import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { I130ByFilingMonth } from "../I130ByFilingMonth";

describe("I130ByFilingMonth", () => {
  it("names the day half were approved only for a month that has one, newest month first", () => {
    const { container } = render(
      <I130ByFilingMonth
        asOf="2026-12-22"
        months={[
          { month: "2026-03", people: 27, approved: 16, halfDays: 170 },
          { month: "2026-04", people: 31, approved: 11, halfDays: null },
          { month: "2026-10", people: 6, approved: 0, halfDays: null },
        ]}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("As of December 22, 2026");
    expect(text).toContain("None yet, of 6");
    expect(text).toContain("35% approved, 11 of 31");
    expect(screen.getAllByText(/Half approved within/)).toHaveLength(1);
    expect(text.indexOf("October 2026")).toBeLessThan(text.indexOf("March 2026"));
  });

  it("draws nothing with no month to show", () => {
    expect(render(<I130ByFilingMonth asOf="2026-12-22" months={[]} />).container).toBeEmptyDOMElement();
  });
});

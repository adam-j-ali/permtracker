import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { InterviewShares, interviewShareLine } from "../InterviewShares";

describe("InterviewShares", () => {
  it("says how many of the reports that say came without an interview, for each group with a figure", () => {
    render(
      <InterviewShares
        groups={[
          { group: "employment-based", share: { answered: 1788, waived: 312 } },
          { group: "family-based", share: null },
        ]}
      />,
    );
    expect(screen.getByText("Of the 1,788 employment-based green cards whose reports say how the interview went, 312 came without one.")).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByText(/likelier to post about a waived interview/)).toBeTruthy();
  });

  it("draws nothing without a figure, or from a summary older than it", () => {
    const { container } = render(<InterviewShares groups={[{ group: "employment-based", share: null }, { group: "family-based", share: undefined }]} />);
    expect(container.innerHTML).toBe("");
  });

  it("names the office, and says none or every one in words", () => {
    expect(interviewShareLine("family-based", { answered: 7, waived: 0 }, "the Tampa field office")).toBe(
      "Of the 7 family-based green cards at the Tampa field office whose reports say how the interview went, none came without one.",
    );
    expect(interviewShareLine("employment-based", { answered: 5, waived: 5 })).toContain("every one came without one.");
  });
});

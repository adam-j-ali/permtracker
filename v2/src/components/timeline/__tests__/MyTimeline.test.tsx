import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { MyTimeline } from "../MyTimeline";

describe("the waiting side's timeline", () => {
  it("draws the road by date, says how long each step has run, and lists what happened newest first", () => {
    const onShowAll = vi.fn();
    render(
      <MyTimeline
        today="2026-12-09"
        onShowAll={onShowAll}
        caseData={{ caseBasis: "employment", ebCategory: "EB-2", pwdFilingDate: "2025-10-01", pwdDeterminationDate: "2026-01-15", eta9089FilingDate: "2026-06-15" }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Your timeline" })).toBeInTheDocument();
    expect(screen.getByText("106 days")).toBeInTheDocument();
    expect(screen.getByText("177 days so far")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items[0]).toMatch(/June 15, 2026.*PERM: filed/);
    fireEvent.click(screen.getByRole("button", { name: /Every case on one chart/ }));
    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it("says how to start it when there are no dates", () => {
    render(<MyTimeline today="2026-12-09" onShowAll={() => {}} caseData={{ caseBasis: "employment", ebCategory: "EB-2" }} />);
    expect(screen.getByText(/No dates yet/)).toBeInTheDocument();
  });
});

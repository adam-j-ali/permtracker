import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { caseRoadView } from "@/lib/caseRoadView";

import { CaseRoadView } from "../CaseRoadView";

describe("CaseRoadView", () => {
  const steps = caseRoadView({
    caseStatus: "i485",
    greenCardPath: "adjustment",
    pwdDeterminationDate: "2024-05-20",
    i140ApprovalDate: "2025-11-04",
    i485FilingDate: "2026-03-02",
  });

  it("puts the current step's note under the whole track, headed by its name, when the road runs sideways", () => {
    const { container } = render(<CaseRoadView steps={steps} extra={{ i485: "A long note" }} notesBelow />);
    expect(screen.getByRole("heading", { name: /I-485/ })).toBeTruthy();
    expect(container.querySelector("ol")?.textContent).not.toContain("A long note");
    expect(container.textContent).toContain("A long note");
  });

  it("lists every step in order, the one the case is on marked as the current step", () => {
    render(<CaseRoadView steps={steps} />);
    const items = screen.getAllByRole("listitem").filter((li) => li.parentElement?.tagName === "OL");
    expect(items).toHaveLength(7);
    const current = items.filter((li) => li.getAttribute("aria-current") === "step");
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain("I-485");
  });

  it("says each step's state in words, never by colour alone", () => {
    const { container } = render(<CaseRoadView steps={steps} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Done");
    expect(text).toContain("Where your case is");
    expect(text).toContain("Ahead");
  });

  it("shows a step's dates and a page's own line under it", () => {
    const { container } = render(<CaseRoadView steps={steps} extra={{ i485: <span>Estimate line</span> }} />);
    expect(container.textContent).toContain("I-485 filed, Mar 2, 2026");
    expect(container.textContent).toContain("Estimate line");
  });
});

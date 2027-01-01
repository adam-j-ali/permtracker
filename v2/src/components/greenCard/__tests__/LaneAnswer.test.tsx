import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { LaneAnswer } from "../LaneAnswer";
import { I485_FIELD_OFFICE, PERM_WAITING } from "../samples";

describe("the answer inside the case's own card", () => {
  it("prints the likely day, its range and the place in line, each once, and folds how it was counted", () => {
    const { container } = render(<LaneAnswer data={PERM_WAITING} caseId="c1" />);
    expect(screen.getByText("Jan 12, 2027")).toBeInTheDocument();
    expect(screen.getByText("Between Dec 18, 2026 and Feb 9, 2027")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Likely decided around");
    expect(container.querySelector("details[data-fold='how']")).not.toHaveAttribute("open");
  });

  it("asks for the one missing fact with the button that adds it", () => {
    const line = "Add the day your I-485 was filed to see when it's likely decided.";
    render(<LaneAnswer data={{ ...I485_FIELD_OFFICE, nowLine: line, nowWindow: null, inquiries: [] }} caseId="c1" />);
    expect(screen.getByText(/to see when it's likely decided/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add the date" })).toHaveAttribute("href", "/cases/c1?edit=1");
  });

  it("draws nothing with nothing to say", () => {
    const { container } = render(<LaneAnswer data={{ ...I485_FIELD_OFFICE, nowLine: null, nowWindow: null, places: [], inquiries: [] }} caseId="c1" />);
    expect(container).toBeEmptyDOMElement();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ToolCallCard } from "../ToolCallCard";
import { ToolTraceContext } from "../ToolTrace";

/** A step's whole question and answer hold case details: they're drawn in an admin's own chat and nobody else's. */
describe("a finished step's trace", () => {
  const step = <ToolCallCard tool="queryCases" arguments='{"status":"pwd"}' result='{"error":"The list could not be read"}' status="error" executedAt={Date.UTC(2026, 11, 23, 12)} />;

  it("isn't drawn for anyone but an admin", () => {
    render(step);
    expect(screen.queryByText("What it got back")).toBeNull();
  });

  it("shows an admin what was asked and the whole answer", () => {
    render(<ToolTraceContext value={true}>{step}</ToolTraceContext>);
    expect(screen.getByLabelText("What it asked").textContent).toContain('"status": "pwd"');
    expect(screen.getByLabelText("What it got back").textContent).toContain("The list could not be read");
    expect(screen.getByText(/queryCases, Dec 23, 2026, 7:00:00/)).toBeTruthy();
  });
});

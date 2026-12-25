import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { DenialReach } from "../DenialReach";

/**
 * The component exists because a rate and a share point in opposite directions
 * on this data, so the tests that matter are the ones proving both are shown
 * and that neither is silently turned into the other.
 *
 * Figures below are the real ones from the current disclosure window, so a
 * change in the shape of the data shows up here as a deliberate edit rather
 * than as a component that quietly keeps rendering.
 */
const TOTAL_DECIDED = 355130;
const TOTAL_DENIED = 11357;

const FLAGS = [
  { label: "Employer had a layoff", decided: 10222, denied: 56 },
  { label: "Worker has an ownership interest", decided: 1308, denied: 275 },
  { label: "Position isn’t full time", decided: 396, denied: 215 },
];

function renderReach() {
  return render(
    <DenialReach
      rows={FLAGS}
      totalDecided={TOTAL_DECIDED}
      totalDenied={TOTAL_DENIED}
      unitLabel="Declared factor"
      caption="Each declared factor's share of decided cases and share of all denials"
    />,
  );
}

describe("DenialReach", () => {
  it("shows reach and share as two numbers, never one blended figure or a rate", () => {
    render(
      <DenialReach
        rows={[{ label: "Position isn’t full time", decided: 396, denied: 215 }]}
        totalDecided={TOTAL_DECIDED}
        totalDenied={TOTAL_DENIED}
        unitLabel="Declared factor"
        caption="y"
      />,
    );
    const cells = screen.getAllByRole("cell").map((c) => c.textContent?.trim());
    // 396 / 355,130 = 0.11% of cases. 215 / 11,357 = 1.9% of denials.
    expect(cells).toContain("0.1%");
    expect(cells).toContain("1.9%");
    expect(cells.join(" ")).not.toContain("54%");
  });

  it("carries every count, under the name on a phone", () => {
    const { container } = renderReach();
    const cells = screen.getAllByRole("cell").map((c) => c.textContent?.trim());
    expect(cells).toContain("10,222");
    expect(cells).toContain("215");
    expect(container.querySelector("tbody [data-folded]")!.textContent).toContain("Denied:");
  });
});

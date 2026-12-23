/** An H-1B petition's reported pace on its case: the day is said as ahead while it is, and as passed after it. */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

import { H1bWaitNote } from "../H1bWaitNote";

const step = { median: 60, p25: 40, p75: 90, n: 45, bins: [] };
vi.mock("@/hooks/useStepFigures", () => ({ useStepFigures: () => ({ figures: { h1b: { premium: step, regular: step } } }) }));

const said = (today: string) => {
  const { container, unmount } = render(<H1bWaitNote caseData={{ h1bFilingDate: "2026-10-01" }} premiumKept today={today} />);
  const text = container.textContent ?? "";
  unmount();
  return text;
};

describe("the H-1B pace line", () => {
  it("names the day while it's ahead, through the day itself, and says it passed after", () => {
    expect(said("2026-11-29")).toContain("that is by Nov 30, 2026.");
    expect(said("2026-11-30")).not.toContain("passed");
    expect(said("2026-12-01")).toContain("that was by Nov 30, 2026. That day has passed.");
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StepTimeline } from "../StepTimeline";

const spread = (p50: number, n = 1000) => ({ n, p10: p50 - 40, p25: p50 - 30, p50, p75: p50 + 40, p90: p50 + 54 });

describe("the recruitment steps on one line of time", () => {
  it("puts them in the order they ran, the first at the line's start, each named under it", () => {
    const { container } = render(<StepTimeline lead={{ firstStep: spread(122), lastStep: spread(87), secondAd: spread(94), jobOrderEnd: spread(81) }} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent!.replace(/\s+/g, " ").trim())).toEqual([
      "1 First recruitment step 122 days before Half the cases: 162 to 92 days before filing",
      "2 Second Sunday ad 94 days before Half the cases: 134 to 64 days before filing",
      "3 Last recruitment step 87 days before Half the cases: 127 to 57 days before filing",
      "4 Job order's last day 81 days before Half the cases: 121 to 51 days before filing",
    ]);
    expect([...container.querySelectorAll<HTMLElement>("[data-tip]")].map((m) => m.style.left)).toEqual(["0%", "23%", "28.7%", "33.6%"]);
  });

  it("leaves out a step without a figure, and draws nothing without any", () => {
    render(<StepTimeline lead={{ firstStep: spread(122), lastStep: null, secondAd: null, jobOrderEnd: null }} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    const { container } = render(<StepTimeline lead={{ firstStep: null, lastStep: null, secondAd: null, jobOrderEnd: null }} />);
    expect(container.innerHTML).toBe("");
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LineChart, datesThatFit } from "../LineChart";

const points = [
  { date: "2026-10-25", value: 81727 },
  { date: "2026-10-26", value: 81257 },
  { date: "2026-10-27", value: 80793 },
  { date: "2026-10-28", value: 80776 },
];

describe("LineChart", () => {
  it("names its ends, marks the live point and lists every day for a screen reader", () => {
    const { container } = render(<LineChart points={points} label="Cases in analyst review" noun="cases" nowLabel="Now" />);
    // Two drawings, a phone's and a wider one; the page shows one at a time.
    const drawn = screen.getAllByRole("group");
    expect(drawn).toHaveLength(2);
    for (const g of drawn) expect(g.getAttribute("aria-label")).toBe("Cases in analyst review: 81,727 on Oct 25, 2026, 80,776 now.");
    expect(container.querySelectorAll("circle")).toHaveLength(2);
    const rows = [...container.querySelectorAll("tbody tr")].map((r) => r.textContent?.trim());
    expect(rows).toEqual(["Oct 25, 2026 81,727", "Oct 26, 2026 81,257", "Oct 27, 2026 80,793", "Now 80,776"]);
  });

  it("draws no live mark when every point is a day's end, and nothing for a single point", () => {
    const { container } = render(<LineChart points={points} label="L" noun="cases" />);
    expect(container.querySelectorAll("circle")).toHaveLength(0);
    const one = render(<LineChart points={points.slice(0, 1)} label="L" noun="cases" />);
    expect(one.container.innerHTML).toBe("");
  });
});

describe("the dates under a line chart", () => {
  const months = ["December 2023", "March 2024", "September 2024", "April 2025", "September 2026"];
  const name = (i: number) => months[i]!;

  it("names fewer dates as the plot narrows, and always both ends", () => {
    expect(datesThatFit(5, 5, 60, name).at).toEqual([0, 1, 2, 3, 4]);
    expect(datesThatFit(5, 5, 24, name).at).toEqual([0, 2, 4]);
    expect(datesThatFit(5, 5, 16, name).at).toEqual([0, 4]);
  });

  it("stacks the two ends where they can't share a line", () => {
    const { at, name: words } = datesThatFit(5, 5, 11, name);
    expect(at.map(words)).toEqual(["December\n2023", "September\n2026"]);
  });
});

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DaysColumns, busiestHalf } from "../DaysColumns";
import { WaitBars } from "../WaitBars";

describe("WaitBars", () => {
  it("draws each wait in proportion to the longest, and prints its days", () => {
    const { container } = render(
      <WaitBars label="Days" rows={[{ key: "a", label: "This one", days: 400, tone: "own" }, { key: "b", label: "Everyone", days: 300 }]} />,
    );
    const widths = [...container.querySelectorAll<HTMLElement>("[data-tip] > span")].map((e) => e.style.width);
    expect(widths).toEqual(["100%", "75%"]);
    expect(container.textContent).toContain("400 days");
  });

  it("draws nothing without a wait", () => {
    expect(render(<WaitBars label="Days" rows={[]} />).container.innerHTML).toBe("");
  });
});

describe("busiestHalf", () => {
  it("is the shortest run holding half, and the fullest of two as short", () => {
    expect(busiestHalf([2, 6, 6, 4, 1, 1, 1, 3])).toEqual({ from: 1, to: 2, n: 12 });
    expect(busiestHalf([1, 9, 1])).toEqual({ from: 1, to: 1, n: 9 });
    expect(busiestHalf([5, 0, 5])).toEqual({ from: 0, to: 0, n: 5 });
    expect(busiestHalf([0, 0])).toBeNull();
  });

  it("says that run in days, and an open end as one", () => {
    const words = (counts: number[]) => render(<DaysColumns bins={{ width: 14, top: 14 * (counts.length - 1), counts }} />).container.textContent;
    expect(words([2, 6, 6, 4, 1, 1, 1, 3])).toContain("12 of 24 cases took 14 to 41 days");
    expect(words([1, 1, 9])).toContain("9 of 11 cases took 28 days or more");
  });

  it("prints every column's count while they fit, never a zero, then the tallest's and the last one's", () => {
    const counts = (n: number[]) => [...render(<DaysColumns bins={{ width: 14, top: 14 * (n.length - 1), counts: n }} />).container.querySelectorAll(".day-col")].map((e) => e.textContent!.trim()).filter(Boolean);
    expect(counts([2, 6, 0, 4])).toEqual(["2", "6", "4"]);
    expect(counts([1, 9, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5])).toEqual(["9", "5"]);
    expect(counts([1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 9, 5])).toEqual(["9"]);
  });
});

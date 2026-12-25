import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FieldPosition, gatheredBars } from "../FieldPosition";

/** Each histogram bar says roughly where it sits, how many it holds, and whether the subject is in it. */
describe("FieldPosition tooltips", () => {
  const population = [100, 110, 120, 130, 140, 150, 160, 170, 180, 380];

  it("gives every bar its count against the whole field, and marks the subject's bar", () => {
    const { container } = render(
      <FieldPosition population={population} value={380} valueLabel="380 days" measure="Median days to decision" />,
    );
    const tips = [...container.querySelectorAll("[data-tip]")].map((el) => el.getAttribute("data-tip") ?? "");
    expect(tips).toHaveLength(28);
    expect(tips.every((t) => /^Around \d+\n\d+ of 10 in the field/.test(t))).toBe(true);
    expect(tips.filter((t) => t.includes("This one: 380 days"))).toHaveLength(1);
    expect(tips[27]).toContain("1 of 10 in the field");
    expect(container.querySelector("[title]")).toBeNull();
  });

  // The figure and the comparison after it read as one run of text to search engines
  // and screen readers when nothing separates them ("380 daysslower than 90%", Nov 4 2026).
  it("keeps a space between the figure and the comparison", () => {
    const { container } = render(
      <FieldPosition population={population} value={380} valueLabel="380 days" measure="Median days to decision" />,
    );
    expect(container.textContent).toMatch(/380 days \S/);
  });
});

/** Two sponsors far from everyone else (5 and 1,152 days) used to squeeze the other 200 into a few bars. */
describe("FieldPosition with its ends gathered", () => {
  const field = [5, ...Array.from({ length: 200 }, (_, i) => 340 + i), 1152];

  it("spreads the field over round bars and gathers only what's past them", () => {
    const bars = gatheredBars(field);
    expect(bars[0]).toEqual({ from: null, to: 340 });
    expect(bars.at(-1)).toEqual({ from: 540, to: null });
    expect(bars.slice(1, -1).every((b) => b.to! - b.from! === 10)).toBe(true);
    expect(gatheredBars(Array.from({ length: 100 }, (_, i) => i)).every((b) => b.from !== null)).toBe(true);
  });

  it("counts everyone once, names the end columns in words and marks the subject's own", () => {
    const at = (value: number) => {
      const { container } = render(<FieldPosition gatherEnds population={field} value={value} valueLabel={`${value} days`} measure="Median days to decision" format={(n) => `${n} days`} />);
      return { tips: [...container.querySelectorAll("[data-tip]")].map((el) => el.getAttribute("data-tip")!), text: container.textContent };
    };
    const { tips, text } = at(1152);
    expect(tips.reduce((n, t) => n + Number(/\n(\d+) of/.exec(t)![1]), 0)).toBe(field.length);
    expect(text).toContain("Under 340 days");
    expect(text).toContain("540 days and over");
    expect(tips.filter((t) => t.includes("This one"))).toEqual(["540 days and over\n1 of 202 in the field\nThis one: 1152 days"]);
    expect(at(350).tips.find((t) => t.includes("This one"))).toMatch(/^350 days to under 360 days\n/);
  });
});

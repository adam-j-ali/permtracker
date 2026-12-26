import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BarRows, QuarterlyEmpty, StackedBar, barRowTip, type BarRow } from "../BarRows";

/**
 * Every page that draws BarRows or a StackedBar gets hover detail from the
 * row itself, so the tests pin what a row says without any caller's help.
 */

const ROWS: BarRow[] = [
  { key: "a", label: "I-140 immigrant petition", sub: "4,210 pending, 3,900 decided in the quarter", value: 6.2, text: "6.2 mo" },
  { key: "b", label: <span translate="no">Acme Corp</span>, value: 41, text: "41 days" },
  { key: "c", label: "Newark, NJ", value: null, text: "" },
];

describe("BarRows inline", () => {
  it("gives every row's figure one width, so a short figure doesn't lengthen its track", () => {
    const rows: BarRow[] = [
      { key: "a", label: "Dhaka", value: 49, text: "4.1 years back" },
      { key: "b", label: "Doha", value: 36, text: "3 years back" },
      { key: "c", label: "Kabul", value: null, text: "", nullText: "Not shown" },
    ];
    const { container } = render(<BarRows rows={rows} inline />);
    const widths = [...container.querySelectorAll("li > span.font-mono")].map((el) => (el as HTMLElement).style.width);
    expect(widths).toEqual(["14ch", "14ch", "14ch"]);
  });
});

describe("BarRows tooltips", () => {
  it("derives the tip from the label, the figure and the sub-line", () => {
    expect(barRowTip(ROWS[0]!)).toBe("I-140 immigrant petition\n6.2 mo\n4,210 pending, 3,900 decided in the quarter");
  });

  it("reads the words out of a label that is markup, not a string", () => {
    expect(barRowTip(ROWS[1]!)).toBe("Acme Corp\n41 days");
  });

  it("says withheld for a null value rather than an empty figure", () => {
    expect(barRowTip(ROWS[2]!)).toBe("Newark, NJ\nwithheld");
  });

  it("prints what a row's missing value means where withheld isn't true", () => {
    const na: BarRow = { key: "d", label: "Abuja", value: null, text: "No figure", nullText: "No figure" };
    expect(barRowTip(na)).toBe("Abuja\nNo figure");
    const { container } = render(<BarRows label="Waits" rows={[na]} />);
    expect(container.textContent).toContain("No figure");
    expect(container.textContent).not.toContain("withheld");
  });

  it("lets a caller say more than the row prints", () => {
    expect(barRowTip({ ...ROWS[0]!, tip: "Custom\n1 line" })).toBe("Custom\n1 line");
  });

  it("puts the tip on each row and shows it on hover", () => {
    const { container } = render(<BarRows label="Median months" rows={ROWS} />);
    const marks = container.querySelectorAll("[data-tip]");
    expect(marks).toHaveLength(3);
    fireEvent.pointerMove(marks[0]!, { pointerType: "mouse" });
    expect(document.querySelector(".chart-tip")?.textContent).toContain("6.2 mo");
  });
});

describe("StackedBar tooltips", () => {
  it("gives each segment its count and its share of the whole bar", () => {
    const { container } = render(
      <StackedBar
        label="EB-2 by country"
        total={200}
        segments={[
          { key: "in", label: "India", value: 150 },
          { key: "cn", label: "China", value: 50 },
        ]}
      />,
    );
    const tips = [...container.querySelectorAll("[data-tip]")].map((el) => el.getAttribute("data-tip"));
    expect(tips).toEqual(["India\n150\n75% of 200 in all", "China\n50\n25% of 200 in all"]);
  });

  it("prints a small share as it is, never a 0% its count doesn't have, and draws a zero as no bar", () => {
    // Arrange: a judge's FY2026 outcomes, 25 relief grants of 6,087 decisions
    const segments = [
      { key: "removed", label: "Ordered removed", value: 6062 },
      { key: "relief", label: "Relief granted", value: 25 },
      { key: "protection", label: "Protection granted", value: 0 },
    ];
    // Act
    const { container } = render(<StackedBar label="Outcomes" segments={segments} />);
    const bars = render(<BarRows rows={[{ key: "a", label: "FY2018", value: 0, text: "0" }, { key: "b", label: "FY2026", value: 6087, text: "6,087" }]} />);
    // Assert
    const legend = container.querySelector("ul")?.textContent ?? "";
    expect(legend).toContain("Relief granted 25 (0.4%)");
    expect(legend).not.toMatch(/\(0%\)/);
    const widths = [...bars.container.querySelectorAll("li [style]")].map((el) => (el as HTMLElement).style.width);
    expect(widths).toEqual(["0%", "100%"]);
  });
});

describe("QuarterlyEmpty", () => {
  it("says what will show, names the file, and links USCIS's own page in a new tab, in the shared empty box", () => {
    const { container, getByRole } = render(<QuarterlyEmpty file="i485_performance_data" />);
    const title = getByRole("heading", { level: 2, name: "USCIS's quarterly figures will show here" });
    const box = title.closest("section")!;
    expect(box.className).toMatch(/\bshadow-hard-sm\b/);
    expect(box.className).toMatch(/\bbg-tint\b/);
    expect(container.textContent).toContain("(i485_performance_data)");
    const link = getByRole("link", { name: /immigration and citizenship data page/ });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});

describe("BarRows with a link in its label", () => {
  it("gives the link its own room on a phone, so it can't lie over the bar", () => {
    for (const inline of [false, true]) {
      const { container, unmount } = render(<BarRows rows={[{ key: "a", label: <a href="/x">Acme</a>, value: 3, text: "3" }]} inline={inline} />);
      // An inline link's padding takes no room and would cover the bar, so its line leaves that much under it.
      expect(container.querySelector("a")!.closest("p")!.className).toContain("max-sm:has-[a]:pb-3");
      unmount();
    }
  });
});

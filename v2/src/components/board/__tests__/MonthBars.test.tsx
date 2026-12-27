import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MonthBars, type MonthBarsScheme } from "@/components/board/MonthBars";
import { MonthDays } from "@/components/board/MonthDays";
import type { BoardBar } from "@/lib/boardMonths";

afterEach(cleanup);

const bar = (key: string, label: string, fields: Partial<BoardBar>): BoardBar => ({
  key,
  label,
  certified: 0,
  denied: 0,
  withdrawn: 0,
  decided: 0,
  waiting: 0,
  total: 0,
  current: false,
  front: false,
  href: null,
  previous: null,
  lastYear: null,
  through: null,
  ...fields,
});

const grains = (bars: BoardBar[]) => ({ month: bars, quarter: bars, fy: bars });

const WAGE: MonthBarsScheme = {
  nouns: "PERM wage requests",
  parts: {
    filed: [
      { key: "decided", text: "Decided" },
      { key: "waiting", text: "Still waiting" },
    ],
    decided: [{ key: "decided", text: "Determinations" }],
  },
  units: { filed: "Requests filed", decided: "Determinations" },
  decidedWord: "determinations",
  monthPages: false,
  gapKey: "Too few in DOL's files to count",
};

// The table under the chart, every period in rows (the chart's own table is for a screen reader and comes first).
const periodTable = () => within(document.querySelectorAll<HTMLElement>("table")[1]!);
const headers = () => periodTable().getAllByRole("columnheader").map((h) => h.textContent!.trim());

describe("MonthBars", () => {
  it("keeps the PERM board's three outcomes and month pages by default", () => {
    const filed = [bar("2026-10-01", "Oct 2026", { certified: 5, denied: 1, withdrawn: 1, waiting: 3, decided: 7, total: 10, href: "/perm-queue/2026-10" })];
    render(<MonthBars bars={{ filed: grains(filed), decided: grains([]) }} />);
    expect(headers()).toEqual(["Month", "Cases filed", "Certified", "Denied", "Withdrawn", "Still waiting", "Against the one before"]);
    expect(screen.getByText(/Each filing month opens its own page/)).toBeTruthy();
  });

  it("splits a wage request's months by its own parts, and draws an uncounted month as a gap, never a zero", () => {
    const filed = [bar("2026-08-01", "Aug 2026", { decided: 11026, waiting: 4490, total: 15516, front: true })];
    const decided = [
      bar("2025-09-01", "Sep 2025", { decided: 17851, total: 17851 }),
      bar("2025-10-01", "Oct 2025", { gap: true, uncounted: ["Oct 2025"] }),
      bar("2025-07-01", "Jul to Sep 2025", { decided: 2000, total: 2000, uncounted: ["Aug 2025"] }),
    ];
    render(<MonthBars bars={{ filed: grains(filed), decided: grains(decided) }} scheme={WAGE} />);
    expect(headers()).toEqual(["Month", "Requests filed", "Decided", "Still waiting", "Against the one before"]);
    expect(screen.queryByText(/opens its own page/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Decided in" }));
    expect(headers()).toEqual(["Month", "Determinations", "Determinations", "Against the one before"]);
    // Each cell's words, without the phone's folded lines under the period.
    const words = (c: Element) => {
      const copy = c.cloneNode(true) as Element;
      copy.querySelector("[data-folded]")?.remove();
      return copy.textContent!.trim();
    };
    const rows = periodTable().getAllByRole("row").slice(1).map((r) => [...r.children].map(words));
    expect(rows).toContainEqual(["Oct 2025", "Not counted", "", "Not counted: Oct 2025"]);
    expect(rows).toContainEqual(["Jul to Sep 2025", "2,000", "2,000", "Not counted: Aug 2025"]);
    // A phone reads the columns it can't show under the period.
    expect(document.querySelectorAll("table")[1]!.querySelector("tbody [data-folded]")!.textContent).toContain(
      "Against the one before: Not counted: Aug 2025",
    );
    expect(screen.getByText("Too few in DOL's files to count")).toBeTruthy();
  });

  it("offers only the lenses and periods its scheme names, and marks its own agency and month pages", () => {
    const filed = [
      bar("2026-03-01", "Mar 2026", { certified: 40, denied: 5, withdrawn: 1, waiting: 54, decided: 46, total: 100, front: true, href: "/m/2026-03" }),
    ];
    const scheme: MonthBarsScheme = {
      nouns: "I-485s with IOE numbers",
      parts: {
        filed: [
          { key: "certified", text: "Approved" },
          { key: "denied", text: "Denied or closed" },
          { key: "withdrawn", text: "Withdrawn" },
          { key: "waiting", text: "Still waiting" },
        ],
        decided: [],
      },
      units: { filed: "Cases received", decided: "" },
      decidedWord: "decided",
      monthPages: true,
      lenses: ["filed"],
      grains: ["month", "quarter"],
      agency: "USCIS",
      monthPagesNote: "Each month opens the form's page at that month.",
    };
    const { container } = render(<MonthBars bars={{ filed: grains(filed), decided: grains([]) }} scheme={scheme} />);
    expect(screen.queryByRole("button", { name: "Decided in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Filed in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fiscal year" })).toBeNull();
    expect(screen.getByRole("button", { name: "Quarter" })).toBeTruthy();
    expect(container.textContent).toContain("USCIS is here");
    expect(container.textContent).not.toContain("DOL is");
    expect(screen.getByText("Each month opens the form's page at that month.")).toBeTruthy();
    expect(headers()).toEqual(["Month", "Cases received", "Approved", "Denied or closed", "Withdrawn", "Still waiting", "Against the one before"]);
  });

  it("opens on a year earlier for a record that follows the seasons, and still switches to the period before", () => {
    const filed = [
      bar("2026-01-01", "Jan 2026", {
        decided: 10000,
        total: 10573,
        waiting: 573,
        previous: { label: "Dec 2025", total: 1982 },
        lastYear: { label: "Jan 2025", total: 9329 },
      }),
    ];
    render(<MonthBars bars={{ filed: grains(filed), decided: grains([]) }} scheme={WAGE} initialCompare="last-year" />);
    expect(headers().at(-1)).toBe("Against a year earlier");
    expect(screen.getByText(/\+13% on Jan 2025/, { selector: "p" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "The period before" }));
    expect(screen.getByText(/\+433% on Dec 2025/, { selector: "p" })).toBeTruthy();
  });
});

describe("MonthDays", () => {
  const months = [
    { key: "2026-07", label: "Jul 2026", days: [{ date: "2026-07-01", filed: 900, waiting: 0, decided: 900 }] },
    {
      key: "2026-08",
      label: "Aug 2026",
      days: [
        { date: "2026-08-24", filed: 700, waiting: 300, decided: 400 },
        { date: "2026-08-25", filed: 636, waiting: 617, decided: 19 },
      ],
    },
  ];

  it("opens on the month DOL is deciding, and another month in place, each with a link to its list", () => {
    render(<MonthDays months={months} initial="2026-08" frontDay="2026-08-25" nouns="wage requests" casesHref="/pwd-cases?month={month}#browse" />);
    expect(screen.getByText(/1,336 wage requests filed, 917 still in process/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /filed in Aug 2026/ }).getAttribute("href")).toBe("/pwd-cases?month=2026-08#browse");
    fireEvent.click(screen.getByRole("button", { name: "Jul 2026" }));
    expect(screen.getByText(/900 wage requests filed, 0 still in process/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /filed in Jul 2026/ }).getAttribute("href")).toBe("/pwd-cases?month=2026-07#browse");
  });

  it("opens on the newest month when DOL's isn't one it holds", () => {
    render(<MonthDays months={months} initial="2026-05" frontDay={null} nouns="wage requests" casesHref="/x?month={month}" />);
    expect(screen.getByRole("link", { name: /filed in Aug 2026/ })).toBeTruthy();
  });
});

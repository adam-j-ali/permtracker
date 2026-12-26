import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { shareApproved, shareSentence, shareTrend } from "@/components/uscis/figurePoints";
import { UscisFigureChart, type FigurePoint } from "@/components/uscis/UscisFigureChart";

const point = (key: string, approved: number | null, denied: number | null): FigurePoint => ({
  key,
  label: `FY${key}`,
  month: `${key}-09`,
  cells: {
    approved: { value: approved, text: approved === null ? "Withheld" : approved.toLocaleString("en-US") },
    denied: { value: denied, text: denied === null ? "Withheld" : denied.toLocaleString("en-US") },
  },
});

describe("the share USCIS approved of those it decided", () => {
  it("counts approvals over approvals and denials, and nothing when a count is withheld or nothing was decided", () => {
    expect(shareApproved(point("2026", 1527, 4152))).toBeCloseTo(0.269, 3);
    expect(shareApproved(point("2026", null, 4152))).toBeNull();
    expect(shareApproved(point("2026", 0, 0))).toBeNull();
    expect(shareSentence(point("2026", 1527, 4152), "VAWA self-petitions")).toBe(
      "USCIS approved 27% of the VAWA self-petitions it decided: 1,527 approved and 4,152 denied",
    );
    expect(shareSentence(point("2026", 5, null), "VAWA self-petitions")).toBeNull();
  });

  it("says which way it moved, and calls two points or less the same", () => {
    expect(shareTrend(0.269, 0.681, "in FY2025")).toEqual({ text: "Down from 68% in FY2025", dir: "down", tone: "bad" });
    expect(shareTrend(0.86, 0.79, "in FY2023")).toEqual({ text: "Up from 79% in FY2023", dir: "up", tone: "good" });
    expect(shareTrend(0.433, 0.457, "in FY2025")?.dir).toBe("down");
    expect(shareTrend(0.433, 0.45, "in FY2025")).toEqual({ text: "About the same as in FY2025", dir: "level", tone: "neutral" });
    expect(shareTrend(0.5, null, "in FY2025")).toBeUndefined();
  });

  it("opens the chart on the share, leaves a gap where a count is withheld, and keeps every count in the table", () => {
    const { container } = render(
      <UscisFigureChart
        kind="bars"
        label="Petitions each fiscal year"
        periodName="Fiscal year"
        noun="petitions"
        series={[
          { key: "approved", label: "Approved" },
          { key: "denied", label: "Denied" },
        ]}
        points={[point("2024", 11866, 2680), point("2025", null, 4177), point("2026", 1527, 4152)]}
        share="first"
      />,
    );
    expect((screen.getByLabelText("What to show") as HTMLSelectElement).value).toBe("share");
    expect(screen.getByRole("img", { name: /82% of those decided were approved in FY2024, 27% in FY2026/ })).toBeTruthy();
    expect(container.querySelectorAll(".col-stack")).toHaveLength(2);
    const table = screen.getAllByRole("table").at(-1)!;
    // What a phone repeats under a row's name is left out: rows are read as their columns.
    table.querySelectorAll("[data-folded]").forEach((e) => e.remove());
    expect(within(table).getByRole("columnheader", { name: "Approval rate" })).toBeTruthy();
    expect(within(table).getAllByRole("row")[1]!.textContent).toMatch(/FY2026\s*27%\s*1,527\s*4,152/);
    expect(within(table).getAllByRole("row")[2]!.textContent).toMatch(/FY2025\s*Not available\s*Withheld\s*4,177/);
  });
});

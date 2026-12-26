import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { QueueMonthChart } from "../QueueMonthChart";
import { findVolumeAnomalies, type MonthQueue } from "@/lib/queueAhead";

/**
 * The chart's job is to let someone locate themselves in a queue, so what is
 * pinned here is: finished months join one column, the reader's own month always
 * stands alone, and a collapsed month is explained.
 */

function month(filingMonth: string, total: number, decided: number): MonthQueue {
  return {
    filingMonth,
    total,
    pending: total - decided,
    decided,
    decidedPct: total > 0 ? (decided / total) * 100 : null,
  };
}

const SERIES: MonthQueue[] = [
  month("2025-06", 14_000, 14_000),
  month("2025-07", 13_500, 13_400),
  month("2025-08", 14_200, 9_000),
  month("2025-09", 13_800, 4_000),
  month("2025-10", 1_616, 300),
  month("2025-11", 14_100, 0),
  month("2025-12", 13_900, 0),
];

describe("QueueMonthChart", () => {
  const rows = () => screen.getAllByRole("row").slice(1).map((r) => r.textContent ?? "");

  it("joins the finished months into one first column and keeps the rest", () => {
    // Arrange: June 2025 is done and July 99% done; August isn't
    render(<QueueMonthChart months={SERIES} />);
    // Assert
    expect(rows()).toHaveLength(SERIES.length - 1);
    expect(rows()[0]).toMatch(/Before August 2025\s*100/);
    expect(rows()[1]).toMatch(/August 2025\s*5,200/);
  });

  it("answers in a sentence with what's still open before the reader's month", () => {
    render(<QueueMonthChart months={SERIES} selectedMonth="2025-09" />);
    expect(screen.getByText("5,300 cases filed before September 2025 are still open.")).toBeInTheDocument();
  });

  // The estimate above the chart counts only cases in line, so the sentence gives that count beside the open one.
  it("says how many of the open ones are in DOL's line when some aren't", () => {
    const held = SERIES.map((m) => (m.filingMonth === "2025-08" ? { ...m, analystReview: 5_000 } : m));
    render(<QueueMonthChart months={held} selectedMonth="2025-09" />);
    expect(screen.getByText(/^5,300 cases filed before September 2025 are still open, 5,100 of them in DOL's line/)).toBeInTheDocument();
  });

  it("never folds the reader's own month into the finished column", () => {
    render(<QueueMonthChart months={SERIES} selectedMonth="2025-06" />);
    expect(rows()[0]).toMatch(/June 2025/);
    expect(rows()).toHaveLength(SERIES.length);
  });

  it("labels the collapsed month and says what it holds", () => {
    render(
      <QueueMonthChart months={SERIES} anomalies={findVolumeAnomalies(SERIES)} />,
    );
    expect(screen.getByText(/One month is small/)).toBeInTheDocument();
    expect(screen.getAllByText("October 2025").length).toBeGreaterThan(0);
    // The small column says why on hover (ChartTips), not in a native title,
    // so a mouse never sees two tooltips.
    expect(
      [...document.querySelectorAll("[data-tip]")].filter((el) =>
        el.getAttribute("data-tip")?.includes("Far fewer cases were filed in this month"),
      ),
    ).toHaveLength(1);
    expect(screen.getByText(/1,616 against a neighbouring average of 13,950/))
      .toBeInTheDocument();
    // The cliff is described as real data, not apologised for as a gap.
    expect(
      screen.getByText(/what the records contain\. It isn't a gap in them/),
    ).toBeInTheDocument();
  });

  it("says nothing about anomalies when there are none", () => {
    render(<QueueMonthChart months={SERIES} />);
    expect(screen.queryByText(/is small|are small/)).not.toBeInTheDocument();
  });

  it("points at the source page rather than rendering an empty frame", () => {
    render(<QueueMonthChart months={[]} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /processing times/ })).toHaveAttribute(
      "href",
      "/perm-queue#wait",
    );
  });
});

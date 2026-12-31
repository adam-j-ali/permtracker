import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { DecisionsByMonth } from "../DecisionsByMonth";
import { PwdBacklogChart } from "../PwdBacklogChart";
import { printedMonths, type DolUpdateRow } from "@/lib/dolUpdates";
import { QueueMonthsTable, QueueReadings, namedReadings, queueCleared } from "../QueueReadings";

/**
 * The processing-times page's three series, tested on the two things that can
 * silently be wrong: whether a control re-scopes anything, and whether a
 * figure changes meaning when the window does.
 *
 * The second one is the subtle failure. "Moved 2 months" against the reading
 * before it is a fact about the queue; recomputed against whatever happens to
 * be the first row on screen, it becomes a fact about the control, and it
 * would read identically.
 */

const READINGS = [
  { asOf: "2026-01-05", frontierMonth: "2024-08" },
  { asOf: "2026-02-02", frontierMonth: "2024-09" },
  { asOf: "2026-03-02", frontierMonth: "2024-11" },
  { asOf: "2026-04-06", frontierMonth: "2024-12" },
  { asOf: "2026-05-04", frontierMonth: "2025-02" },
  { asOf: "2026-06-01", frontierMonth: "2025-02" },
  { asOf: "2026-07-06", frontierMonth: "2025-04" },
  { asOf: "2026-08-03", frontierMonth: "2025-05" },
];

const openTable = (label = "Table") =>
  fireEvent.click(screen.getByRole("button", { name: label }));

/**
 * Scope every table assertion to the table. The chart carries the same month
 * names and the same dates in its axis and its bar rows, so an unscoped query
 * either finds two matches or, worse, finds the chart's copy and passes while
 * the table is wrong.
 */
const table = () => within(screen.getByRole("table"));

describe("QueueReadings", () => {
  it("opens on how many months of filings DOL cleared, and how long that took", () => {
    const { container } = render(<QueueReadings points={[...READINGS].reverse()} />);
    expect(container.querySelector("[data-answer]")?.textContent).toBe(
      "DOL cleared 9 months of filings in 7 months, from January 5, 2026 to August 3, 2026.",
    );
    expect(container.textContent).toContain("It went from deciding August 2024 filings to May 2025 ones.");
    expect(queueCleared({ asOf: "2025-08-14", frontierMonth: "2024-05" }, { asOf: "2026-10-21", frontierMonth: "2026-01" })).toBe(
      "DOL cleared 20 months of filings in 14 months.",
    );
  });

  it("draws and says the same span when the newest 24 updates print no month", () => {
    const update = (asOf: string, analystMonth: string | null): DolUpdateRow =>
      ({ asOf, analystMonth, auditMonth: null, averageDays: null, averageMonth: null, averageWindow: null, archivedFrom: null });
    const silent = Array.from({ length: 24 }, (_, i) => update(`2027-${String(Math.floor(i / 2) + 1).padStart(2, "0")}-${i % 2 ? "20" : "05"}`, null));
    const { points, stoppedOn } = printedMonths([...silent, ...READINGS.map((r) => update(r.asOf, r.frontierMonth))].sort((a, b) => b.asOf.localeCompare(a.asOf)));
    expect(stoppedOn).toBe("2027-01-05");
    const { container } = render(<QueueReadings points={points} />);
    const marks = [...container.querySelectorAll("[data-tip]")].map((m) => m.getAttribute("data-tip")!.split("\n")[0]);
    expect(marks).toHaveLength(READINGS.length);
    expect(container.querySelector("[data-answer]")?.textContent).toContain(`from ${marks[0]} to ${marks.at(-1)}.`);
    expect(printedMonths(silent)).toEqual({ points: [], stoppedOn: null });
  });

  it("claims no pace when the line held or the readings are days apart", () => {
    const at = (asOf: string, frontierMonth: string) => ({ asOf, frontierMonth });
    expect(queueCleared(at("2026-01-05", "2024-08"), at("2026-06-05", "2024-08"))).toBeNull();
    expect(queueCleared(at("2026-08-20", "2025-09"), at("2026-08-28", "2025-11"))).toBeNull();
    const { container } = render(<QueueReadings points={[at("2026-01-05", "2024-08"), at("2026-06-05", "2024-08")]} />);
    expect(container.querySelector('svg[preserveAspectRatio="none"]')).toBeNull(); // the chart, not a header's sort mark
    expect(container.querySelector("table")).not.toBeNull();
  });

  it("names four readings, fewer where the middle ones crowd an end", () => {
    expect([...namedReadings(READINGS)]).toEqual([0, 2, 5, 7]);
    const crowded = [
      { asOf: "2026-08-20", frontierMonth: "2025-09" },
      { asOf: "2026-08-27", frontierMonth: "2025-10" },
      { asOf: "2026-08-28", frontierMonth: "2025-11" },
    ];
    expect([...namedReadings(crowded)]).toEqual([0, 2]);
  });

  it("puts every reading on the line and in the table, a week with no move said as one", () => {
    const { container } = render(<QueueReadings points={READINGS} />);
    expect(container.querySelectorAll("[data-tip]")).toHaveLength(8);
    openTable();
    const row = (day: string) => within(table().getByText(day).closest("tr")!);
    expect(row("March 2, 2026").getByText("+2 months")).toBeInTheDocument();
    expect(row("June 1, 2026").getByText("no change")).toBeInTheDocument();
  });

  it("renders nothing on a single reading", () => {
    const { container } = render(<QueueReadings points={[READINGS[0]!]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("QueueMonthsTable, rebuilt from DOL's files", () => {
  it("dates each row by its month and never calls one a DOL reading", () => {
    const rebuilt = [
      { asOf: "2026-03-01", frontierMonth: "2025-04" },
      { asOf: "2026-04-01", frontierMonth: "2025-05" },
    ];
    const { container } = render(<QueueMonthsTable points={rebuilt} kind="rebuilt" />);
    expect(container.textContent).not.toMatch(/DOL published|2026-04-01|Days since/);
    expect(table().getByText("April 2026")).toBeInTheDocument();
    expect(table().getByText("Typical filing month")).toBeInTheDocument();
  });
});

const DECISIONS = [
  { month: "2025-06", decisions: 15255 },
  { month: "2025-07", decisions: 14998 },
  { month: "2025-08", decisions: 16699 },
  { month: "2025-09", decisions: 14239 },
  { month: "2025-10", decisions: 21 },
  { month: "2025-11", decisions: 8890 },
  { month: "2025-12", decisions: 9198 },
  { month: "2026-01", decisions: 12842 },
];

describe("DecisionsByMonth", () => {
  it("names the month that collapses, and stops there", () => {
    render(<DecisionsByMonth points={DECISIONS} />);
    expect(screen.getByText(/October 2025 carries 21/)).toBeInTheDocument();
    expect(screen.getByText(/the files do(n.t| not) say why/)).toBeInTheDocument();
  });

  it("does not invent an outlier when the record has none", () => {
    render(<DecisionsByMonth points={DECISIONS.slice(0, 4)} />);
    expect(screen.queryByText(/the files do(n.t| not) say why/)).not.toBeInTheDocument();
  });

  it("re-scopes both the bars and the table to the window", () => {
    render(<DecisionsByMonth points={DECISIONS} />);
    expect(screen.getByText(/8 months, 92,142 decisions/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: /Window/ }), {
      target: { value: "6" },
    });
    expect(screen.getByText(/6 months, 61,889 decisions/)).toBeInTheDocument();

    openTable();
    expect(table().queryByText("June 2025")).not.toBeInTheDocument();
    expect(table().getByText("January 2026")).toBeInTheDocument();
  });

  it("carries the month-on-month change in the table, which the bars cannot show", () => {
    render(<DecisionsByMonth points={DECISIONS} />);
    openTable();
    const row = table().getByText("November 2025").closest("tr")!;
    expect(within(row).getByText("+8,869")).toBeInTheDocument();
  });
});

const BACKLOG = [
  { receiptMonth: "2025-12", remainingRequests: 11 },
  { receiptMonth: "2026-01", remainingRequests: 63 },
  { receiptMonth: "2026-02", remainingRequests: 106 },
  { receiptMonth: "2026-03", remainingRequests: 627 },
  { receiptMonth: "2026-04", remainingRequests: 14386 },
];

describe("PwdBacklogChart", () => {
  it("offers no scope control when there is no case to scope around", () => {
    render(<PwdBacklogChart backlog={BACKLOG} />);
    expect(screen.queryByRole("combobox", { name: /Show/ })).not.toBeInTheDocument();
  });

  it("runs the pile total forward, which is the figure that answers what is ahead", () => {
    render(<PwdBacklogChart backlog={BACKLOG} />);
    openTable();
    const row = table().getByText("March 2026").closest("tr")!;
    // 11 + 63 + 106 + 627
    expect(within(row).getByText("807")).toBeInTheDocument();
    // The pile total, in the footer. April's running total is the same number,
    // which is the arithmetic working rather than a duplicate.
    const foot = table().getByText("Whole pile").closest("tr")!;
    expect(within(foot).getByText("15,193")).toBeInTheDocument();
  });

  it("filters the pile to what sits ahead of a given month", () => {
    render(<PwdBacklogChart backlog={BACKLOG} selectedMonth="2026-03" />);
    expect(screen.getByText(/15,193 of 15,193 pending requests/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: /Show/ }), {
      target: { value: "ahead" },
    });
    expect(screen.getByText(/180 of 15,193 pending requests/)).toBeInTheDocument();
    openTable();
    expect(table().queryByText("April 2026")).not.toBeInTheDocument();
    expect(table().getByText("January 2026")).toBeInTheDocument();
  });

  it("keeps 'this month and older' meaning the same when the view is narrowed", () => {
    render(<PwdBacklogChart backlog={BACKLOG} selectedMonth="2026-03" />);
    fireEvent.change(screen.getByRole("combobox", { name: /Show/ }), {
      target: { value: "from" },
    });
    openTable();
    // March is now the first row shown; its running total is still measured
    // from the oldest month in the whole pile, not from the top of the view.
    const row = table().getByText("March 2026").closest("tr")!;
    expect(within(row).getByText("807")).toBeInTheDocument();
  });
});

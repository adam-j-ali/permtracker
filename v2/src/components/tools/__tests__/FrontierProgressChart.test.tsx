import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { FrontierProgressChart, type FrontierPoint } from "../FrontierProgressChart";

/**
 * The reconstructed queue-advance series, in both readings.
 *
 * The figure the chart cannot show is the decision count behind each point. A
 * month whose median sits on 8,890 decisions and one sitting on 19,787 are
 * not equally solid, and the line draws them at identical weight, so the table
 * carries the count and the chart does not pretend to.
 */

const HISTORY: FrontierPoint[] = [
  { decisionMonth: "2025-09", medianFilingMonth: "2024-06", decisions: 14239 },
  { decisionMonth: "2025-11", medianFilingMonth: "2024-07", decisions: 8890 },
  { decisionMonth: "2025-12", medianFilingMonth: "2024-07", decisions: 9198 },
  { decisionMonth: "2026-01", medianFilingMonth: "2024-08", decisions: 12842 },
  { decisionMonth: "2026-02", medianFilingMonth: "2024-09", decisions: 14327 },
  { decisionMonth: "2026-03", medianFilingMonth: "2024-11", decisions: 14671 },
  { decisionMonth: "2026-04", medianFilingMonth: "2024-12", decisions: 15003 },
  { decisionMonth: "2026-05", medianFilingMonth: "2025-02", decisions: 17811 },
  { decisionMonth: "2026-06", medianFilingMonth: "2025-05", decisions: 19787 },
];

const table = () => within(screen.getByRole("table"));

describe("FrontierProgressChart", () => {
  it("draws the line and keeps the same series as rows in the document", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    // The computer's drawing and the phone's; the page shows one at a time.
    expect(screen.getAllByRole("group", { name: /advanced from/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(table().getByText("19,787")).toBeInTheDocument();
  });

  it("states how much queue moved in how much calendar, both measured", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    // Jun 2024 to May 2025 is 11 months of queue, across 9 months of calendar.
    expect(screen.getByText("DOL moved through 11 months of filings in 9 months. In June 2026 it was 3 months short of yours.")).toBeInTheDocument();
    // Both lines carry their name on the drawing.
    expect(screen.getAllByText("You filed Aug 2025")).toHaveLength(2);
    expect(screen.getAllByText("DOL was deciding")).toHaveLength(2);
  });

  it("says when the line has reached or passed the reader's month", () => {
    const { rerender } = render(<FrontierProgressChart history={HISTORY} filingMonth="2025-05" />);
    expect(screen.getByText(/In June 2026 it was on yours\./)).toBeInTheDocument();
    rerender(<FrontierProgressChart history={HISTORY} filingMonth="2024-10" />);
    expect(screen.getByText(/By June 2026 it was past yours\./)).toBeInTheDocument();
  });

  it("re-scopes to a window and recomputes the span with it", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    fireEvent.change(screen.getByRole("combobox", { name: /Window/ }), {
      target: { value: "6" },
    });
    expect(screen.getByText(/January 2026 to June 2026/)).toBeInTheDocument();
    expect(screen.getByText(/DOL moved through 9 months of filings in 5 months\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(table().queryByText("September 2025")).not.toBeInTheDocument();
    expect(table().getByText("June 2026")).toBeInTheDocument();
  });

  it("measures each month's advance against the record, not the window", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    fireEvent.change(screen.getByRole("combobox", { name: /Window/ }), {
      target: { value: "6" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    // January 2026 is the oldest row on screen and still shows the month it
    // gained on December 2025, which is off screen.
    const row = table().getByText("January 2026").closest("tr")!;
    expect(within(row).getByText("+1 month")).toBeInTheDocument();
  });

  it("records a month where the queue did not advance as exactly that", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    const row = table().getByText("December 2025").closest("tr")!;
    expect(within(row).getByText("no change")).toBeInTheDocument();
  });

  /**
   * The readout. It is keyed by keyboard here rather than by pointer because
   * happy-dom gives every element a zero-width bounding box, so the layer's
   * client-pixel-to-viewBox conversion has nothing to divide by and correctly
   * refuses to guess. The arrow path exercises the same `points` array.
   */
  it("names the month drawn, its median filing month and the decisions behind it", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    const readout = screen.getAllByRole("slider", { name: /arrow keys/i })[0]!;

    fireEvent.keyDown(readout, { key: "Home" });
    expect(readout).toHaveAttribute(
      "aria-valuetext",
      "Decisions in September 2025, Typical filing month: June 2024",
    );

    fireEvent.keyDown(readout, { key: "ArrowRight" });
    expect(readout).toHaveAttribute(
      "aria-valuetext",
      "Decisions in November 2025, Typical filing month: July 2024",
    );
    // The count behind the median, which the line cannot draw. Read off the
    // live region, so the announcement is checked and not just the paint.
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("Across 8,890 decisions");

    fireEvent.keyDown(readout, { key: "End" });
    expect(readout).toHaveAttribute(
      "aria-valuetext",
      "Decisions in June 2026, Typical filing month: May 2025",
    );
  });

  it("steps through the window on screen, not the whole record", () => {
    render(<FrontierProgressChart history={HISTORY} filingMonth="2025-08" />);
    fireEvent.change(screen.getByRole("combobox", { name: /Window/ }), {
      target: { value: "6" },
    });
    const readout = screen.getAllByRole("slider", { name: /arrow keys/i })[0]!;
    // Six points on screen, so five steps from end to end.
    expect(readout).toHaveAttribute("aria-valuemax", "5");

    fireEvent.keyDown(readout, { key: "Home" });
    expect(readout).toHaveAttribute(
      "aria-valuetext",
      "Decisions in January 2026, Typical filing month: August 2024",
    );
  });

  it("renders nothing rather than an empty frame on a single point", () => {
    const { container } = render(
      <FrontierProgressChart history={[HISTORY[0]!]} filingMonth="2025-08" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

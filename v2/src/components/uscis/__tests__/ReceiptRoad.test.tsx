/**
 * A receipt's road on its lookup (plan N27 E): each status the sample saw it hold, dated and in the status colours, how
 * long after USCIS received it, and dimmed, how long the next step usually takes, with the count and how young the
 * measurement is.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";

import { ReceiptRoad } from "../ReceiptRoad";

const visits = [
  { status: "Case Was Received and A Receipt Notice Was Sent", grp: "waiting", firstSeen: "2026-11-04", lastSeen: "2026-11-24", uscOn: "2026-11-03" },
  { status: "Biometrics Appointment Was Scheduled", grp: "waiting", firstSeen: "2026-12-01", lastSeen: "2026-12-15", uscOn: null },
];

const steps: StepTimesDoc = {
  as_of: "2026-12-15",
  since: "2026-11-25",
  days: 20,
  figures: [
    {
      form: "I-485", office: null, id: "biometrics-decided", from: "biometrics", to: "decided", reported: null,
      entered: 412, reached: 120, skipped: 3, observedDays: 20, p25: 9, median: 18, medianLow: 15, medianHigh: 20, p75: null,
      curve: [],
    },
  ],
};

describe("ReceiptRoad", () => {
  it("lists each status in order with its day, its colour and the days after received", () => {
    const { container, getByRole } = render(
      <ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />,
    );
    const text = container.textContent ?? "";
    expect(getByRole("heading", { level: 2 }).textContent).toBe("This receipt's road");
    expect(text).toContain("November 3, 2026, the day USCIS gives");
    expect(text).toContain("Between our checks on November 24, 2026 and December 1, 2026");
    expect(text).toContain("About 24 days after USCIS received it");
    expect(text).toContain("At this step for about 18 days by our last check");
    expect(container.querySelectorAll("ol > li .bg-soft-wait").length).toBe(2);
  });

  it("dims the next step with its median, range and count, and says the measurement is young", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Next, usually: a decision");
    expect(text).toContain("Half of the I-485 cases we watched reached a decision within 18 days of biometrics (likely 15 to 20 days), from 412 cases.");
    expect(text).toContain("measured over 20 days so far");
    expect(container.querySelector(".border-dashed")).not.toBeNull();
  });

  it("says nothing it doesn't have: no next step for another form, no young note without figures", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-765" source="history" steps={null} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("Next, usually");
    expect(text).not.toContain("so far");
    expect(text).toContain("Every status our sample saw this receipt hold");
  });

  it("marks a road read from a person's own account as theirs", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="account" steps={null} />);
    expect(container.textContent).toContain("They stay in this browser.");
  });
});

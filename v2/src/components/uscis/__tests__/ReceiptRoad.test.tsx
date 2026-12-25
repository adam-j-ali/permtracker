/**
 * A receipt's road on its lookup (plan N27 E): the newest status first with what it means and how long the next step
 * usually takes (its count, and how young the measurement is), then every earlier status with its day.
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
  it("opens on the newest status, then lists the earlier ones with their days and colours", () => {
    const { container, getByRole } = render(
      <ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />,
    );
    const text = container.textContent ?? "";
    expect(getByRole("heading", { level: 2 }).textContent).toBe("This receipt's road");
    expect(text).toContain("November 3, 2026");
    expect(text).toContain("Between our checks on November 24, 2026 and December 1, 2026");
    expect(text).toContain("About 24 days after USCIS received it");
    expect(text).toContain("At this step for about 18 days by our last check");
    expect(container.querySelectorAll(".bg-soft-wait").length).toBe(2);
    expect(text.indexOf("Biometrics")).toBeLessThan(text.indexOf("Before that"));
    expect(text).toContain("Still to come: interview and decision");
  });

  it("says how long the next step takes with its range and count, and that the measurement is young", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Half of the I-485 cases we watched reached a decision within 18 days of biometrics (likely 15 to 20 days), from 412 cases.");
    expect(text).toContain("Measured over 20 days so far");
  });

  it("says nothing it doesn't have: no next step for another form, no young note without figures", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-765" source="history" steps={null} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("cases we watched");
    expect(text).not.toContain("so far");
    expect(text).toContain("Every status we've seen on this receipt");
  });
});

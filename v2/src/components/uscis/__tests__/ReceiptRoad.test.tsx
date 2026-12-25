/**
 * A receipt's timeline on its lookup (plan N27 E): every status in order with its day and the days between, what's still
 * ahead, each stop opening to USCIS's words, and how long the next step usually takes with its count and how young it is.
 */
import { fireEvent, render } from "@testing-library/react";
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
  it("runs oldest first: what's done, where it is now and what's ahead, each named for a reader who can't see it", () => {
    const { container, getByRole } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />);
    expect(getByRole("heading", { level: 2 }).textContent).toBe("This receipt's timeline");
    const stops = [...container.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(stops).toHaveLength(4);
    expect(stops[0]).toMatch(/Received.*Nov 3, 2026.*done/);
    expect(stops[1]).toMatch(/Now.*Biometrics.*About Nov 27.*where it is now/);
    expect(stops[2]).toMatch(/Interview.*Not seen yet.*not reached/);
    expect(stops[3]).toMatch(/Decision.*Not yet.*not reached/);
    expect(stops[0]).toContain("24 days");
    expect(stops[1]).toContain("18 days so far");
    expect(container.textContent).toContain("42 days since received, by our last check");
    expect(container.querySelectorAll(".stop-art-idle")).toHaveLength(2);
  });

  it("opens a stop to USCIS's words, the day in full and what it means, one at a time", () => {
    const { container, getAllByRole } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />);
    const [first, second] = getAllByRole("button");
    fireEvent.click(second!);
    expect(second!.getAttribute("aria-expanded")).toBe("true");
    const panel = container.querySelector("li div:not([hidden])");
    expect(panel?.textContent).toContain("Between our checks on November 24, 2026 and December 1, 2026, about 24 days after USCIS received it.");
    fireEvent.click(first!);
    expect(second!.getAttribute("aria-expanded")).toBe("false");
  });

  it("says how long the next step takes with its range and count, and that the measurement is young", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-485" source="moves" steps={steps} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Half of the I-485 cases we watched reached a decision within 18 days of biometrics (likely 15 to 20 days), from 412 cases.");
    expect(text).toContain("Measured over 20 days so far");
  });

  it("says nothing it doesn't have: no next step for another form, and none measured from receipt for an old case", () => {
    const { container } = render(<ReceiptRoad road={receiptRoad(visits)} form="I-765" source="history" steps={null} />);
    expect(container.textContent).not.toContain("cases we watched");
    expect(container.textContent).toContain("Every status we've seen on this receipt");
    const waiting = receiptRoad([{ status: "USCIS Is currently Processing the Case", grp: "waiting", firstSeen: "2026-11-26", lastSeen: "2026-12-20", uscOn: null }]);
    const fromReceived = { ...steps, figures: [{ ...steps.figures[0]!, id: "received-biometrics", from: "received" as const, to: "biometrics" as const }] };
    const old = render(<ReceiptRoad road={waiting} form="I-485" source="moves" month="2026-03" steps={fromReceived} />).container.textContent;
    expect(old).toContain("About 9 months since received");
    expect(old).not.toContain("cases we watched");
  });
});

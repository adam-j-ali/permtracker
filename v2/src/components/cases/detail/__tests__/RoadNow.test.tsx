/** Where a case is, said once: the step's answer, what else each step under way says, and whose case the words are about. */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { caseRoadView, type RoadWindow } from "@/lib/caseRoadView";
import { RoadNow } from "../RoadNow";

const TODAY = "2026-12-26";
const concurrent = caseRoadView({
  caseStatus: "i485",
  greenCardPath: "adjustment",
  eta9089CertificationDate: "2026-02-09",
  i140FilingDate: "2026-06-01",
  i485FilingDate: "2026-06-01",
});
const window: RoadWindow = { step: "i485", from: "2027-03-12", to: "2027-07-13", source: "reported" };
const lines = { i140: "Likely decided by Feb 1, 2027.", i485: "Likely decided between Mar 12, 2027 and Jul 13, 2027, counted from your I-485 filing." };
const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ");

describe("RoadNow", () => {
  it("answers for the step the case is at, once, and each other step under way says its own", () => {
    render(<RoadNow title="The road" steps={concurrent} window={window} lines={lines} today={TODAY} />);
    const card = screen.getByRole("region", { name: "The road" });
    expect(text(card)).toContain("I-485 decision, likely");
    expect(text(card)).toContain("March to July 2027");
    expect(text(card).split("Likely decided between").length).toBe(2);
    expect(text(within(card).getByRole("heading", { name: "I-140" }).parentElement)).toContain("Likely decided by Feb 1, 2027.");
  });

  it("speaks of the case on the case manager's side and of your case on the client's", () => {
    const { rerender } = render(<RoadNow title="The road" steps={concurrent} window={window} lines={lines} today={TODAY} />);
    const card = () => text(screen.getByRole("region", { name: "The road" }));
    expect(card()).toContain("counted from the I-485 filing");
    expect(card()).not.toMatch(/\byour\b/i);
    rerender(<RoadNow title="The road" steps={concurrent} window={window} lines={lines} today={TODAY} mine />);
    expect(card()).toContain("counted from your I-485 filing");
  });

  it("says a PERM past DOL's line is later than expected, and since when", () => {
    const steps = caseRoadView({ caseStatus: "eta9089", eta9089FilingDate: "2025-01-06" });
    render(<RoadNow title="The road" steps={steps} window={null} long={{ step: "perm", since: "2025-01-06", days: 719 }} today={TODAY} workedOut="#dol-decision" />);
    const card = screen.getByRole("region", { name: "The road" });
    expect(text(card)).toContain("PERM decision Waiting since Jan 6, 2025 Later than expected 719 days so far.");
    expect(within(card).getByRole("link", { name: /How this is worked out/ })).toHaveAttribute("href", "#dol-decision");
  });
});

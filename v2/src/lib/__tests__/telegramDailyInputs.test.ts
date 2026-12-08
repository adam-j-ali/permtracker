import { describe, expect, it } from "vitest";

import { receiptBlock } from "@convex/lib/receiptBlocks";
import type { CaseChange } from "@/lib/db/changes";
import { approvalsByReceived, permStepsOf, topCertifiers } from "@/lib/telegramDailyInputs";

let serial = 0;
function move(over: Partial<CaseChange> = {}): CaseChange {
  serial += 1;
  return {
    caseNumber: `G-100-26030-${String(700000 + serial)}`,
    program: "perm",
    observedOn: "2026-12-08",
    fromStatus: "ANALYST REVIEW",
    toStatus: "CERTIFIED",
    isFinal: true,
    employerName: "An Employer LLC",
    employerSlug: "an-employer-llc",
    jobTitle: "A job",
    filingDate: "2026-03-30",
    ...over,
  };
}

describe("the day message's inputs", () => {
  it("counts each PERM case that moved into a letter or an appeal today, by DOL's own words", () => {
    // Arrange
    const changes = [
      move({ toStatus: "RFI ISSUED", isFinal: false }),
      move({ toStatus: "RFI ISSUED", isFinal: false }),
      move({ toStatus: "PENDING AUDIT RESPONSE", isFinal: false }),
      move({ toStatus: "APPLICATION ON HOLD", isFinal: false }),
      move({ fromStatus: "DENIED", toStatus: "RECONSIDERATION APPEALS", isFinal: false }),
      move({ fromStatus: "RECONSIDERATION APPEALS", toStatus: "BALCA APPEALS", isFinal: false }),
      move({ fromStatus: "RFI ISSUED", toStatus: "RFI ISSUED", isFinal: false }),
      move({ program: "pwd", toStatus: "RFI ISSUED", isFinal: false }),
      move(),
    ];
    // Act and assert: a relabel to the same status, another program and a certification aren't steps
    expect(permStepsOf(changes)).toEqual({ rfi: 2, audit: 1, supervised: 0, onHold: 1, appeals: 2 });
  });

  it("names the employers DOL certified the most for, two or more each, with their pages", () => {
    // Arrange
    const changes = [
      ...Array.from({ length: 3 }, () => move()),
      ...Array.from({ length: 2 }, () => move({ employerName: "Second Co", employerSlug: "second-co" })),
      move({ employerName: "One Off Inc", employerSlug: "one-off-inc" }),
      move({ employerName: "Denied Co", employerSlug: "denied-co", toStatus: "DENIED" }),
      move({ employerName: "Denied Co", employerSlug: "denied-co", toStatus: "DENIED" }),
    ];
    // Act and assert
    expect(topCertifiers(changes)).toEqual([
      { name: "An Employer LLC", url: "https://permtracker.app/perm-employers/an-employer-llc", n: 3 },
      { name: "Second Co", url: "https://permtracker.app/perm-employers/second-co", n: 2 },
    ]);
  });

  it("counts the day's USCIS approvals by the month their block was received, never a decision of another kind", () => {
    // Arrange
    // Test numbers that can't be a real case (test-receipts-safe.test.ts): the IOE00000000 family, a fiscal year 30.
    const rows = [
      { receipt: "IOE0000000001", grp: "approved", status: "Case Was Approved", form: "I-485" },
      { receipt: "IOE0000000002", grp: "approved", status: "Case Was Approved", form: "I-485" },
      { receipt: "IOE0000000003", grp: "rfe", status: "Request for Evidence Was Sent", form: "I-485" },
      { receipt: "LIN3099999999", grp: "approved", status: "Case Was Approved", form: "I-765" },
    ];
    const block = receiptBlock("IOE0000000001")!;
    expect(receiptBlock("LIN3099999999")).not.toBe(block);
    const spans = { [block]: { _received_from: "2026-03-02", _received_to: "2026-03-05" } };
    // Act and assert: a block with no received days is left out, never guessed
    expect(approvalsByReceived(rows, spans)).toEqual({ "2026-03": 2 });
  });
});

import { describe, expect, it } from "vitest";

import { nowStepLabel } from "@convex/lib/road/caseRoadView";

// A new case of the person's own asks what it's for before anything else. Until it's answered, no step is where it is.
describe("a case whose kind isn't picked yet", () => {
  const fresh = { caseStatus: "pwd", ownCase: true } as const;

  it("names no step", () => {
    expect(nowStepLabel({ ...fresh } as never)).toBeNull();
    expect(nowStepLabel({ ...fresh, ownCase: undefined, ownRoad: true } as never)).toBeNull();
  });

  it("reads nothing from an office's own reference", () => {
    expect(nowStepLabel({ ...fresh, caseNumber: "ACME-2026-14" } as never)).toBeNull();
  });

  it("names one as soon as it has a kind, a date or a number", () => {
    for (const held of [{ caseBasis: "employment" }, { ebCategory: "EB-2-NIW" }, { pwdFilingDate: "2026-12-03" }, { i140ReceiptNumber: "LIN3590000001" }, { caseNumber: "P-100-26001-123456" }, { caseNumber: "G-100-26001-123456" }]) {
      expect(nowStepLabel({ ...fresh, ...held } as never), JSON.stringify(held)).toMatch(/^Now: /);
    }
  });

  it("leaves a case someone manages as it was", () => {
    expect(nowStepLabel({ caseStatus: "pwd" } as never)).toMatch(/^Now: /);
  });
});

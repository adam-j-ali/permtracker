import { describe, expect, it } from "vitest";

import { extractActiveDeadlines } from "./extractActiveDeadlines";
import { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";

/** A work permit with no I-485 behind it (TPS, DACA, asylum, an H-4 or K-1's own) never reads as a pending I-485's. */
describe("a work permit on a road with no I-485", () => {
  const permit = { caseStatus: "i485", progressStatus: "filed", eadReceiptNumber: "IOE0000000001", eadExpirationDate: "2027-09-01", apExpirationDate: "2027-09-01" };
  const renewals = (c: object) =>
    extractActiveDeadlines(buildDeadlineInput({ ...permit, ...c } as unknown as LooseDeadlineCaseData), "2027-01-04")
      .map((d) => d.type)
      .filter((t) => /^(ead|ap)_/.test(t));

  it.each(["tps", "daca", "asylum", "h4", "k1", "opt", "o1"])("%s: no I-485 renewal reminder", (caseBasis) => {
    expect(renewals({ caseBasis })).toEqual([]);
  });

  it("a pending I-485's still gets one", () => {
    expect(renewals({}).length).toBeGreaterThan(0);
  });
});
